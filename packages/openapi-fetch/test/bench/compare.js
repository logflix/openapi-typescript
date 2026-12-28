// oxlint-disable no-console
// Measures the GET requests per second in the docs and README comparison table.
// Every client runs in its own process, because clients that share one slow each other down.
import { after, bench, runFile } from "node:bench";
import { once } from "node:events";
import { createServer } from "node:http";

const ROUNDS = 5;
const REQUESTS_PER_SAMPLE = 500;

/** Each client gets a base URL and returns a function that sends one request */
const CLIENTS = {
  "openapi-fetch": async (baseUrl) => {
    const { default: createClient } = await import("../../dist/index.mjs");
    const client = createClient({ baseUrl });
    return () => client.GET("/url");
  },
  "openapi-typescript-fetch": async (baseUrl) => {
    const { Fetcher } = await import("openapi-typescript-fetch");
    const fetcher = Fetcher.for();
    fetcher.configure({ baseUrl });
    return fetcher.path("/url").method("get").create();
  },
  "feature-fetch": async (baseUrl) => {
    const { createApiFetchClient } = await import("feature-fetch");
    const client = createApiFetchClient({ baseUrl });
    return () => client.get("/url");
  },
  superagent: async (baseUrl) => {
    const { default: superagent } = await import("superagent");
    return () => superagent.get(`${baseUrl}/url`);
  },
  axios: async (baseUrl) => {
    const { default: axios } = await import("axios");
    const client = axios.create({ baseURL: baseUrl, proxy: false });
    return () => client.get("/url");
  },
};

const { BENCH_CLIENT } = process.env;
if (BENCH_CLIENT) {
  const server = createServer((_request, response) => {
    response.writeHead(200, { "content-type": "application/json" });
    response.end("{}");
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  after(() => server.close());
  const request = await CLIENTS[BENCH_CLIENT](`http://127.0.0.1:${server.address().port}`);
  bench(BENCH_CLIENT, async (context) => {
    context.start();
    for (let i = 0; i < REQUESTS_PER_SAMPLE; i++) {
      await request();
    }
    context.end(REQUESTS_PER_SAMPLE);
  });
} else {
  const names = Object.keys(CLIENTS);
  const rates = Object.fromEntries(names.map((name) => [name, []]));
  for (let round = 0; round < ROUNDS; round++) {
    for (const name of names) {
      for await (const { type, data } of runFile(import.meta.filename, {
        env: { ...process.env, BENCH_CLIENT: name },
      })) {
        if (data.error || type === "bench:diagnostic") {
          throw new Error(`Failed to run ${name}`, { cause: data.error ?? data.message });
        }
        if (type === "bench:complete") {
          rates[name].push(...data.samples.map(({ rate }) => rate));
        }
      }
    }
  }
  const medians = names.map((name) => rates[name].sort((a, b) => a - b)[Math.floor(rates[name].length / 2)]);
  const fastest = Math.max(...medians);
  console.table(
    names.map((name, i) => ({
      name,
      "ops/s (median)": Math.round(medians[i]),
      "times slower": Number((fastest / medians[i]).toFixed(2)),
    })),
  );
}
