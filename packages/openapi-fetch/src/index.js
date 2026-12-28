// settings & const
/** Prefixes (and separators of exploded params) of the path styles, except for "simple" */
const PREFIXES = { label: ".", matrix: ";" };
/** Path styles by the character before the param name (none for "simple") */
const PATH_STYLES = { ".": "label", ";": "matrix" };
const METHODS = ["GET", "PUT", "POST", "DELETE", "OPTIONS", "HEAD", "PATCH", "TRACE", "QUERY"];
const JSON_HEADERS = { "Content-Type": "application/json" };
const PATH_PARAM_RE = /\{[^{}]+\}/g;
/** Leading "//" (makes the next segment the host), or a "." or ".." segment (removed by the URL parser) */
const UNSAFE_PATH_RE = /^\/\/|(?:^|\/)\.\.?(?![^/?#])/;

/**
 * Returns a cheap, non-cryptographically-secure random ID
 * Courtesy of @imranbarbhuiya (https://github.com/imranbarbhuiya)
 */
export function randomID() {
  return Math.random().toString(36).slice(2, 11);
}

/** Thrown when the response status is not 2xx */
export class ResponseError extends Error {
  name = "ResponseError";

  constructor(schemaPath, response, body) {
    super(`${schemaPath} responded with status ${response.status}`);
    this.schemaPath = schemaPath;
    this.response = response;
    this.status = response.status;
    this.body = body;
  }
}

/**
 * Create an openapi-fetch client.
 * @type {import("./index.js").default}
 */
export default function createClient(clientOptions) {
  let {
    baseUrl = "",
    Request: CustomRequest = globalThis.Request,
    fetch: baseFetch = globalThis.fetch,
    querySerializer: globalQuerySerializer,
    bodySerializer: globalBodySerializer,
    pathSerializer: globalPathSerializer,
    headers: baseHeaders,
    requestInitExt,
    ...baseOptions
  } = { ...clientOptions };
  // only Node.js 18+ (undici) supports this
  if (!(typeof process === "object" && Number.parseInt(process?.versions?.node) >= 18 && process.versions.undici)) {
    requestInitExt = undefined;
  }
  baseUrl = removeTrailingSlash(baseUrl);
  const baseQuerySerializer =
    typeof globalQuerySerializer === "function" ? globalQuerySerializer : createQuerySerializer(globalQuerySerializer);
  const globalMiddlewares = [];

  /**
   * Per-request fetch (keeps settings created in createClient()
   * @param {T} url
   * @param {import('./index.js').FetchOptions<T>} fetchOptions
   */
  async function coreFetch(schemaPath, fetchOptions) {
    const {
      baseUrl: localBaseUrl,
      fetch = baseFetch,
      Request = CustomRequest,
      headers,
      params = {},
      parseAs = "json",
      querySerializer: requestQuerySerializer,
      bodySerializer = globalBodySerializer ?? defaultBodySerializer,
      pathSerializer: requestPathSerializer,
      body,
      middleware: requestMiddlewares = [],
      ...init
    } = fetchOptions;
    const finalBaseUrl = localBaseUrl ? removeTrailingSlash(localBaseUrl) : baseUrl;

    const querySerializer = !requestQuerySerializer
      ? baseQuerySerializer
      : typeof requestQuerySerializer === "function"
        ? requestQuerySerializer
        : createQuerySerializer({
            ...(typeof globalQuerySerializer === "object" && globalQuerySerializer),
            ...requestQuerySerializer,
          });

    const pathSerializer = requestPathSerializer || globalPathSerializer || defaultPathSerializer;

    const mergeAllHeaders = (defaultHeaders) => mergeHeaders(defaultHeaders, baseHeaders, headers, params.header);
    let finalHeaders;
    let serializedBody;
    if (body !== undefined) {
      // defaultBodySerializer() only needs the headers if they change the content type, so usually one merge is enough
      if (bodySerializer === defaultBodySerializer) {
        finalHeaders = mergeAllHeaders(JSON_HEADERS);
      }
      serializedBody = bodySerializer(
        body,
        // Other serializers get only the headers set by the user, without the default Content-Type
        finalHeaders?.get("Content-Type") === "application/json" ? undefined : mergeAllHeaders(),
      );
    }
    finalHeaders =
      // with no body, we should not set Content-Type
      // if serialized body is FormData; browser will correctly set Content-Type & boundary expression
      serializedBody === undefined || serializedBody instanceof FormData
        ? mergeAllHeaders()
        : // the default Content-Type comes first, because null in the headers of the user un-sets it
          (finalHeaders ?? mergeAllHeaders(JSON_HEADERS));

    // Client level middleware take priority over request-level middleware
    const finalMiddlewares = [...globalMiddlewares, ...requestMiddlewares];

    const requestInit = {
      redirect: "follow",
      ...baseOptions,
      ...init,
      body: serializedBody,
      headers: finalHeaders,
    };

    let id;
    let options;
    let request = new Request(
      createFinalURL(schemaPath, { baseUrl: finalBaseUrl, params, querySerializer, pathSerializer }),
      requestInit,
    );
    let response;

    /** Add custom parameters to Request object */
    for (const key in init) {
      if (!(key in request)) {
        request[key] = init[key];
      }
    }

    /** Call a middleware hook, if there is one */
    const callHook = (middleware, hook, context) =>
      middleware &&
      typeof middleware === "object" &&
      typeof middleware[hook] === "function" &&
      middleware[hook]({ request, schemaPath, params, options, id, ...context });

    if (finalMiddlewares.length) {
      id = randomID();

      // middleware (request)
      options = Object.freeze({
        baseUrl: finalBaseUrl,
        fetch,
        parseAs,
        querySerializer,
        bodySerializer,
        pathSerializer,
      });
      for (const m of finalMiddlewares) {
        const result = await callHook(m, "onRequest");
        if (result) {
          if (result instanceof Request) {
            request = result;
          } else if (result instanceof Response) {
            response = result;
            break;
          } else {
            throw new Error("onRequest: must return new Request() or Response() when modifying the request");
          }
        }
      }
    }

    if (!response) {
      // execute in reverse-array order (first priority gets last transform)
      finalMiddlewares.reverse();
      // fetch!
      try {
        response = await fetch(request, requestInitExt, { schemaPath, params });
      } catch (thrown) {
        let error = thrown;
        // middleware (error)
        for (const m of finalMiddlewares) {
          const result = await callHook(m, "onError", { error });
          if (result) {
            // if error is handled by returning a response, skip remaining middleware
            if (result instanceof Response) {
              error = undefined;
              response = result;
              break;
            }
            if (!(result instanceof Error)) {
              throw new Error("onError: must return new Response() or instance of Error");
            }
            error = result;
          }
        }

        // rethrow error if not handled by middleware
        if (error) {
          throw error;
        }
      }

      // middleware (response)
      for (const m of finalMiddlewares) {
        const result = await callHook(m, "onResponse", { response });
        if (result) {
          if (!(result instanceof Response)) {
            throw new Error("onResponse: must return new Response() when modifying the response");
          }
          response = result;
        }
      }
    }

    const contentLength = response.headers.get("Content-Length");
    const isEmpty =
      response.status === 204 ||
      request.method === "HEAD" ||
      (contentLength === "0" && !response.headers.get("Transfer-Encoding")?.includes("chunked"));

    // parse response (falling back to .text() when necessary)
    if (response.ok) {
      if (isEmpty) {
        return undefined;
      }
      // if "stream", skip parsing entirely
      if (parseAs === "stream") {
        return response.body;
      }
      if (parseAs === "json" && !contentLength) {
        // use text() when no content-length is provided to avoid errors parsing empty bodies (200 with no content)
        const raw = await response.text();
        return raw ? JSON.parse(raw) : undefined;
      }
      return response[parseAs]();
    }

    // handle errors (use text() when no content-length to safely handle empty bodies from proxies)
    let errorBody;
    if (!isEmpty) {
      const raw = await response.text();
      try {
        errorBody = JSON.parse(raw); // attempt to parse as JSON
      } catch {
        errorBody = raw || undefined; // keep as raw text (consistent with status 204 handling)
      }
    }
    throw new ResponseError(schemaPath, response, errorBody);
  }

  return {
    request(method, url, init) {
      // custom methods are case-sensitive
      return coreFetch(url, { ...init, method: METHODS.find((m) => m === method.toUpperCase()) ?? method });
    },
    /** Call an endpoint with GET(), PUT(), etc. */
    ...Object.fromEntries(METHODS.map((method) => [method, (url, init) => coreFetch(url, { ...init, method })])),
    /** Register middleware */
    use(...middleware) {
      for (const m of middleware) {
        if (!m) {
          continue;
        }
        if (typeof m !== "object" || !("onRequest" in m || "onResponse" in m || "onError" in m)) {
          throw new Error("Middleware must be an object with one of `onRequest()`, `onResponse() or `onError()`");
        }
        globalMiddlewares.push(m);
      }
    },
    /** Unregister middleware */
    eject(...middleware) {
      for (const m of middleware) {
        const i = globalMiddlewares.indexOf(m);
        if (i !== -1) {
          globalMiddlewares.splice(i, 1);
        }
      }
    },
  };
}

/**
 * Wrap openapi-fetch client to support a path based API.
 * @type {import("./index.js").wrapAsPathBasedClient}
 */
export function wrapAsPathBasedClient(coreClient) {
  // Synthesize the methods of a path the first time it is used, and memoize them on the client, which has the proxy as
  // its prototype. This way, the proxy itself is not on the hot path.
  const client = Object.create(
    new Proxy(coreClient, {
      get(_, url) {
        const forwarder = {};
        for (const method of METHODS) {
          forwarder[method] = (init) => coreClient[method](url, init);
        }
        client[url] = forwarder;
        return forwarder;
      },
    }),
  );
  return client;
}

/**
 * Convenience method to an openapi-fetch path based client.
 * Strictly equivalent to `wrapAsPathBasedClient(createClient(...))`.
 * @type {import("./index.js").createPathBasedClient}
 */
export function createPathBasedClient(clientOptions) {
  return wrapAsPathBasedClient(createClient(clientOptions));
}

// utils

/** Encode a param value, unless reserved characters are allowed */
function encodeValue(value, allowReserved) {
  return allowReserved === true ? value : encodeURIComponent(value);
}

/** Encode characters in a param name or key that would change the structure of the URL */
function encodeKey(key) {
  // most keys need no encoding, and testing is faster than replacing
  return /\W/.test(key) ? key.replace(/[\s#%&+,/;=?\\]/g, encodeURIComponent) : key;
}

/**
 * Serialize primitive param values
 * @type {import("./index.js").serializePrimitiveParam}
 */
export function serializePrimitiveParam(name, value, options) {
  if (value === undefined || value === null) {
    return "";
  }
  if (typeof value === "object") {
    throw new Error(
      "Deeply-nested arrays/objects aren’t supported. Provide your own `querySerializer()` to handle these.",
    );
  }
  return `${name}=${encodeValue(value, options?.allowReserved)}`;
}

/**
 * Serialize object param (shallow only)
 * @type {import("./index.js").serializeObjectParam}
 */
export function serializeObjectParam(name, value, options) {
  if (!value || typeof value !== "object") {
    return "";
  }
  const { style, explode, allowReserved } = options;
  const isDeepObject = style === "deepObject";
  const isExploded = explode !== false || isDeepObject;
  const values = [];
  for (const k in value) {
    const key = encodeKey(k);
    if (isExploded) {
      values.push(serializePrimitiveParam(isDeepObject ? `${name}[${key}]` : key, value[k], options));
    } else {
      values.push(key, encodeValue(value[k], allowReserved));
    }
  }
  // note: values are always joined by comma in explode: false (but joiner can prefix)
  return isExploded ? joinExploded(values, style) : addPrefix(name, values.join(","), style, style === "form");
}

/** Join the values of an exploded param */
function joinExploded(values, style) {
  const prefix = PREFIXES[style] || "";
  return prefix + values.join(prefix || (style === "simple" ? "," : "&"));
}

/** Add what comes before the values of a non-exploded param */
function addPrefix(name, final, style, isNamed) {
  return (PREFIXES[style] || "") + (isNamed || style === "matrix" ? `${name}=` : "") + final;
}

/**
 * Serialize array param (shallow only)
 * @type {import("./index.js").serializeArrayParam}
 */
export function serializeArrayParam(name, value, options) {
  if (!Array.isArray(value)) {
    return "";
  }

  const { style, explode, allowReserved } = options;
  const isExploded = explode !== false;
  const isNamed = style !== "simple" && style !== "label";
  // spreading turns the holes of sparse arrays into undefined
  const values = (isExploded ? [...value] : value).map((v) =>
    isExploded && isNamed ? serializePrimitiveParam(name, v, options) : encodeValue(v, allowReserved),
  );
  // note: for arrays, joiners vary wildly based on style + explode behavior
  return isExploded
    ? joinExploded(values, style)
    : addPrefix(name, values.join({ spaceDelimited: "%20", pipeDelimited: "|" }[style] || ","), style, isNamed);
}

/**
 * Serialize query params to string
 * @type {import("./index.js").createQuerySerializer}
 */
export function createQuerySerializer(options) {
  return function querySerializer(queryParams) {
    if (typeof queryParams === "string") {
      return encodeURIComponent(queryParams);
    }
    const allowReserved = options?.allowReserved;
    const search = [];
    for (const key in queryParams) {
      const name = encodeKey(key);
      const value = queryParams[key];
      if (value === undefined || value === null) {
        continue;
      }
      if (Array.isArray(value)) {
        if (value.length) {
          search.push(
            serializeArrayParam(name, value, { style: "form", explode: true, ...options?.array, allowReserved }),
          );
        }
      } else if (typeof value === "object") {
        search.push(
          serializeObjectParam(name, value, { style: "deepObject", explode: true, ...options?.object, allowReserved }),
        );
      } else {
        search.push(serializePrimitiveParam(name, value, options));
      }
    }
    return search.join("&");
  };
}

/**
 * Handle different OpenAPI 3.x serialization styles
 * @type {import("./index.js").defaultPathSerializer}
 * @see https://swagger.io/docs/specification/serialization/#path
 */
export function defaultPathSerializer(pathname, pathParams) {
  if (!pathname.includes("{")) {
    return pathname;
  }
  const nextURL = pathname.replace(PATH_PARAM_RE, (match) => {
    const explode = match.endsWith("*}");
    let name = match.slice(1, explode ? -2 : -1);
    const style = PATH_STYLES[name[0]];
    if (style) {
      name = name.slice(1);
    }
    const value = pathParams?.[name];
    if (value === undefined || value === null) {
      throw new Error(`Missing path param "${name}"`);
    }
    return typeof value === "object"
      ? (Array.isArray(value) ? serializeArrayParam : serializeObjectParam)(name, value, {
          style: style || "simple",
          explode,
        })
      : addPrefix(name, encodeURIComponent(value), style);
  });
  // compare with the original, because the base URL and path may contain these on purpose
  if (UNSAFE_PATH_RE.test(nextURL) && nextURL.split(UNSAFE_PATH_RE).length > pathname.split(UNSAFE_PATH_RE).length) {
    throw new Error("Unsafe path params");
  }
  return nextURL;
}

/**
 * Serialize body object to string
 * @type {import("./index.js").defaultBodySerializer}
 */
export function defaultBodySerializer(body, headers) {
  if (body instanceof FormData) {
    return body;
  }
  const contentType = headers && mergeHeaders(headers).get("Content-Type");
  if (contentType === "application/x-www-form-urlencoded") {
    return new URLSearchParams(body).toString();
  }
  // strings of other types, like text/plain, are sent as they are
  if (typeof body === "string" && contentType && !/json/i.test(contentType)) {
    return body;
  }
  return JSON.stringify(body);
}

/**
 * Construct URL string from baseUrl and handle path and query params
 * @type {import("./index.js").createFinalURL}
 */
export function createFinalURL(pathname, options) {
  const finalURL = options.pathSerializer(`${options.baseUrl}${pathname}`, options.params.path ?? {});
  const search = options.querySerializer(options.params.querystring ?? options.params.query ?? {});
  const suffix = search.startsWith("?") ? search : `?${search}`;
  return suffix === "?" ? finalURL : finalURL + suffix;
}

/**
 * Merge headers a and b, with b taking priority
 * @type {import("./index.js").mergeHeaders}
 */
export function mergeHeaders(...allHeaders) {
  const finalHeaders = new Headers();
  for (const h of allHeaders) {
    if (!h || typeof h !== "object") {
      continue;
    }
    for (const [k, v] of h instanceof Headers ? h : Object.entries(h)) {
      if (v === null) {
        finalHeaders.delete(k);
      } else if (Array.isArray(v)) {
        for (const v2 of v) {
          finalHeaders.append(k, v2);
        }
      } else if (v !== undefined) {
        finalHeaders.set(k, v);
      }
    }
  }
  return finalHeaders;
}

/**
 * Remove trailing slash from url
 * @type {import("./index.js").removeTrailingSlash}
 */
export function removeTrailingSlash(url) {
  return url.replace(/\/$/, "");
}
