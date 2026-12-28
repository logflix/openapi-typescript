// settings & const
/** Separators (and prefixes, except for "simple") of the path styles */
const JOINERS = { simple: ",", label: ".", matrix: ";" };
const METHODS = ["GET", "PUT", "POST", "DELETE", "OPTIONS", "HEAD", "PATCH", "TRACE", "QUERY"];
const PATH_PARAM_RE = /\{[^{}]+\}/g;
/** Leading "//" (makes the next segment the host), or a "." or ".." segment (removed by the URL parser) */
const UNSAFE_PATH_RE = /^\/\/|(?:^|\/)\.\.?(?![^/?#])/;

const supportsRequestInitExt = () => {
  return (
    typeof process === "object" &&
    Number.parseInt(process?.versions?.node?.substring(0, 2)) >= 18 &&
    process.versions.undici
  );
};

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
    requestInitExt = undefined,
    ...baseOptions
  } = { ...clientOptions };
  requestInitExt = supportsRequestInitExt() ? requestInitExt : undefined;
  baseUrl = removeTrailingSlash(baseUrl);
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
    } = fetchOptions || {};
    let finalBaseUrl = baseUrl;
    if (localBaseUrl) {
      finalBaseUrl = removeTrailingSlash(localBaseUrl) ?? baseUrl;
    }

    let querySerializer =
      typeof globalQuerySerializer === "function"
        ? globalQuerySerializer
        : createQuerySerializer(globalQuerySerializer);
    if (requestQuerySerializer) {
      querySerializer =
        typeof requestQuerySerializer === "function"
          ? requestQuerySerializer
          : createQuerySerializer({
              ...(typeof globalQuerySerializer === "object" ? globalQuerySerializer : {}),
              ...requestQuerySerializer,
            });
    }

    const pathSerializer = requestPathSerializer || globalPathSerializer || defaultPathSerializer;

    const serializedBody =
      body === undefined
        ? undefined
        : bodySerializer(
            body,
            // Note: we declare mergeHeaders() both here and below because it’s a bit of a chicken-or-egg situation:
            // bodySerializer() needs all headers so we aren’t dropping ones set by the user, however,
            // the result of this ALSO sets the lowest-priority content-type header. So we re-merge below,
            // setting the content-type at the very beginning to be overwritten.
            // Lastly, based on the way headers work, it’s not a simple “present-or-not” check because null intentionally un-sets headers.
            mergeHeaders(baseHeaders, headers, params.header),
          );
    const finalHeaders = mergeHeaders(
      // with no body, we should not to set Content-Type
      serializedBody === undefined ||
        // if serialized body is FormData; browser will correctly set Content-Type & boundary expression
        serializedBody instanceof FormData
        ? {}
        : {
            "Content-Type": "application/json",
          },
      baseHeaders,
      headers,
      params.header,
    );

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
        const result = await callHook(m, "onRequest", { request, schemaPath, params, options, id });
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
      } catch (error) {
        let errorAfterMiddleware = error;
        // middleware (error)
        for (const m of finalMiddlewares) {
          const result = await callHook(m, "onError", {
            request,
            error: errorAfterMiddleware,
            schemaPath,
            params,
            options,
            id,
          });
          if (result) {
            // if error is handled by returning a response, skip remaining middleware
            if (result instanceof Response) {
              errorAfterMiddleware = undefined;
              response = result;
              break;
            }
            if (!(result instanceof Error)) {
              throw new Error("onError: must return new Response() or instance of Error");
            }
            errorAfterMiddleware = result;
          }
        }

        // rethrow error if not handled by middleware
        if (errorAfterMiddleware) {
          throw errorAfterMiddleware;
        }
      }

      // middleware (response)
      for (const m of finalMiddlewares) {
        const result = await callHook(m, "onResponse", { request, response, schemaPath, params, options, id });
        if (result) {
          if (!(result instanceof Response)) {
            throw new Error("onResponse: must return new Response() when modifying the response");
          }
          response = result;
        }
      }
    }

    const contentLength = response.headers.get("Content-Length");
    // handle empty content
    if (
      response.status === 204 ||
      request.method === "HEAD" ||
      (contentLength === "0" && !response.headers.get("Transfer-Encoding")?.includes("chunked"))
    ) {
      if (response.ok) {
        return undefined;
      }
      throw new ResponseError(schemaPath, response);
    }

    // parse response (falling back to .text() when necessary)
    if (response.ok) {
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
    const raw = await response.text();
    let errorBody = raw || undefined; // consistent with status 204 handling
    try {
      errorBody = JSON.parse(raw); // attempt to parse as JSON
    } catch {
      // noop - keep as raw text
    }
    throw new ResponseError(schemaPath, response, errorBody);
  }

  return {
    request(method, url, init) {
      const upperCased = method.toUpperCase();
      // custom methods are case-sensitive
      return coreFetch(url, { ...init, method: METHODS.includes(upperCased) ? upperCased : method });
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

/** Call a middleware hook, if there is one */
function callHook(middleware, hook, context) {
  if (middleware && typeof middleware === "object" && typeof middleware[hook] === "function") {
    return middleware[hook](context);
  }
}

/** Encode characters in a param name or key that would change the structure of the URL */
function encodeKey(key) {
  return key.replace(/[\s#%&+,/;=?\\]/g, encodeURIComponent);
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
  return `${name}=${options?.allowReserved === true ? value : encodeURIComponent(value)}`;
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
  const values = [];
  for (const k in value) {
    const key = encodeKey(k);
    if (explode === false && !isDeepObject) {
      values.push(key, allowReserved === true ? value[k] : encodeURIComponent(value[k]));
    } else {
      values.push(serializePrimitiveParam(isDeepObject ? `${name}[${key}]` : key, value[k], options));
    }
  }
  if (explode === false && !isDeepObject) {
    // note: values are always joined by comma in explode: false (but joiner can prefix)
    return addPrefix(name, values.join(","), style, style === "form");
  }
  const joiner = JOINERS[style] || "&";
  return (style === "label" || style === "matrix" ? joiner : "") + values.join(joiner);
}

/** Add what comes before the values of a non-exploded param */
function addPrefix(name, final, style, isNamed) {
  return (style === "label" ? "." : style === "matrix" ? `;${name}=` : isNamed ? `${name}=` : "") + final;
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
  const isUnnamed = style === "simple" || style === "label";
  // spreading turns the holes of sparse arrays into undefined
  const values = (explode === false ? value : [...value]).map((v) =>
    explode !== false && !isUnnamed
      ? serializePrimitiveParam(name, v, options)
      : allowReserved === true
        ? v
        : encodeURIComponent(v),
  );
  if (explode === false) {
    // note: for arrays, joiners vary wildly based on style + explode behavior
    return addPrefix(
      name,
      values.join({ spaceDelimited: "%20", pipeDelimited: "|" }[style] || ","),
      style,
      style !== "simple",
    );
  }
  const joiner = JOINERS[style] || "&";
  return (style === "label" || style === "matrix" ? joiner : "") + values.join(joiner);
}

/**
 * Serialize query params to string
 * @type {import("./index.js").createQuerySerializer}
 */
export function createQuerySerializer(options) {
  return function querySerializer(queryParams) {
    const search = [];
    if (queryParams && typeof queryParams === "object") {
      for (const key in queryParams) {
        const name = encodeKey(key);
        const value = queryParams[key];
        if (value === undefined || value === null) {
          continue;
        }
        const { allowReserved = false } = options ?? {};
        if (Array.isArray(value)) {
          if (value.length) {
            search.push(
              serializeArrayParam(name, value, { style: "form", explode: true, ...options?.array, allowReserved }),
            );
          }
        } else if (typeof value === "object") {
          search.push(
            serializeObjectParam(name, value, {
              style: "deepObject",
              explode: true,
              ...options?.object,
              allowReserved,
            }),
          );
        } else {
          search.push(serializePrimitiveParam(name, value, options));
        }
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
  let nextURL = pathname;
  for (const match of pathname.match(PATH_PARAM_RE) ?? []) {
    let name = match.substring(1, match.length - 1);
    let explode = false;
    let style = "simple";
    if (name.endsWith("*")) {
      explode = true;
      name = name.substring(0, name.length - 1);
    }
    if (name.startsWith(".")) {
      style = "label";
      name = name.substring(1);
    } else if (name.startsWith(";")) {
      style = "matrix";
      name = name.substring(1);
    }
    const value = pathParams?.[name];
    if (value === undefined || value === null) {
      throw new Error(`Missing path param "${name}"`);
    }
    nextURL = nextURL.replace(
      match,
      Array.isArray(value)
        ? serializeArrayParam(name, value, { style, explode })
        : typeof value === "object"
          ? () => serializeObjectParam(name, value, { style, explode }) // keys may contain "$"
          : addPrefix(name, encodeURIComponent(value), style),
    );
  }
  // compare with the original, because the base URL and path may contain these on purpose
  if (nextURL.split(UNSAFE_PATH_RE).length > pathname.split(UNSAFE_PATH_RE).length) {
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
  if (headers) {
    const contentType =
      headers.get instanceof Function
        ? (headers.get("Content-Type") ?? headers.get("content-type"))
        : (headers["Content-Type"] ?? headers["content-type"]);
    if (contentType === "application/x-www-form-urlencoded") {
      return new URLSearchParams(body).toString();
    }
  }
  return JSON.stringify(body);
}

/**
 * Construct URL string from baseUrl and handle path and query params
 * @type {import("./index.js").createFinalURL}
 */
export function createFinalURL(pathname, options) {
  let finalURL = options.pathSerializer(`${options.baseUrl}${pathname}`, options.params.path ?? {});
  let search = options.querySerializer(options.params.query ?? {});
  if (search.startsWith("?")) {
    search = search.substring(1);
  }
  if (search) {
    finalURL += `?${search}`;
  }
  return finalURL;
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
    const iterator = h instanceof Headers ? h.entries() : Object.entries(h);
    for (const [k, v] of iterator) {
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
  if (url.endsWith("/")) {
    return url.substring(0, url.length - 1);
  }
  return url;
}
