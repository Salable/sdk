// Runs against the built package (npm test builds first).
const {test, beforeEach, afterEach} = require("node:test");
const assert = require("node:assert/strict");
const sdk = require("../dist/index.js");

const {Salable} = sdk;
let requests;
let realFetch;

beforeEach(() => {
  requests = [];
  realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    requests.push({url: String(url), headers: new Headers(init?.headers), method: init?.method, body: init?.body});
    return new Response(JSON.stringify({data: [], hasMore: false}), {
      status: 200,
      headers: {"content-type": "application/json"},
    });
  };
});

afterEach(() => {
  globalThis.fetch = realFetch;
});

// v1 is the plain client. Every later version is a factory on it.
function clientFor(version, apiKey) {
  return version === "v1" ? new Salable(apiKey) : Salable[version](apiKey);
}

test("rejects an empty api key", () => {
  for (const version of Salable.apiVersions) {
    for (const apiKey of ["", "   "]) {
      assert.throws(() => clientFor(version, apiKey), /api key is required/);
    }
    assert.throws(() => clientFor(version, {apiKey: " "}), /api key is required/);
  }
});

// Covers every version in versions.json without naming one, so adding or removing a
// version needs no change here.
test("every built version has an entry point and sends its own version header", async () => {
  assert.ok(Salable.apiVersions.length > 0);
  assert.deepEqual(sdk.apiVersions, Salable.apiVersions);

  for (const version of Salable.apiVersions) {
    const salable = clientFor(version, "secret-key");
    assert.equal(salable.apiVersion, version);
    assert.ok(salable instanceof sdk.SalableBase);
    if (version !== "v1") {
      assert.equal(salable.constructor, sdk["SalableV" + version.slice(1)]);
    }

    requests.length = 0;
    await salable.api.products.get();

    assert.equal(requests.length, 1);
    assert.equal(requests[0].headers.get("version"), version);
    assert.equal(requests[0].headers.get("authorization"), "Bearer secret-key");
    assert.ok(new URL(requests[0].url).pathname.endsWith("/api/products"));
  }
});

test("accepts the options object", async () => {
  const version = Salable.apiVersions[0];
  const salable = clientFor(version, {apiKey: "secret-key"});
  await salable.api.products.get();
  assert.equal(requests[0].headers.get("authorization"), "Bearer secret-key");
});

test("there is no free-form version option", async () => {
  const version = Salable.apiVersions[0];
  const salable = clientFor(version, {apiKey: "secret-key", version: "v99"});
  await salable.api.products.get();
  assert.equal(salable.apiVersion, version);
  assert.equal(requests[0].headers.get("version"), version);
});

test("query parameters are sent as strings", async () => {
  const version = Salable.apiVersions[0];
  const salable = clientFor(version, "secret-key");
  await salable.api.products.get({queryParameters: {limit: "20", after: "cursor-from-previous-page"}});
  const url = new URL(requests[0].url);
  assert.equal(url.searchParams.get("limit"), "20");
  assert.equal(url.searchParams.get("after"), "cursor-from-previous-page");
});
