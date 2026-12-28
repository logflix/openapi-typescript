import { assertType, test } from "vitest";
import type { MethodError } from "../../src/index.js";
import { createObservedClient } from "../helpers.js";
import type { paths as GitHub } from "./schemas/github.js";
import type { paths as Stripe } from "./schemas/stripe.js";

test("github", async () => {
  const client = createObservedClient<GitHub>();
  const pathname = "/users/{username}";
  const data = await client.GET(pathname, {
    params: { path: { username: "octocat" } },
  });
  assertType<NonNullable<GitHub[typeof pathname]["get"]["responses"]["200"]["content"]["application/json"]>>(data);
  assertType<NonNullable<GitHub[typeof pathname]["get"]["responses"]["404"]["content"]["application/json"]>>({} as MethodError<typeof client, "get", typeof pathname>);
});

test("stripe", async () => {
  const client = createObservedClient<Stripe>();
  const pathname = "/v1/accounts/{account}";
  const data = await client.GET(pathname, {
    params: { path: { account: "acct_1" } },
  });
  assertType<NonNullable<Stripe[typeof pathname]["get"]["responses"]["200"]["content"]["application/json"]>>(data);
  assertType<NonNullable<Stripe[typeof pathname]["get"]["responses"]["default"]["content"]["application/json"]>>({} as MethodError<typeof client, "get", typeof pathname>);
});
