import { test } from "node:test";
import assert from "node:assert/strict";
import { hit, clientIp } from "./rateLimit.js";

// Minimal stand-in for the counter collection
const fakeModel = ({ failFirst } = {}) => {
  const docs = new Map();
  let fail = failFirst;
  return {
    docs,
    async findOneAndUpdate({ _id }, update) {
      if (fail) { fail = false; throw Object.assign(new Error("dup"), { code: 11000 }); }
      const doc = docs.get(_id) || { count: 0, ...update.$setOnInsert };
      doc.count += update.$inc.count;
      docs.set(_id, doc);
      return doc;
    },
  };
};

test("counts per caller and action, and starts again in the next window", async () => {
  const model = fakeModel();
  const now = 1_800_000_000_000;
  const go = (name, who, t = now) => hit(name, who, { windowSec: 60, now: t, model }).then((r) => r.count);
  assert.equal(await go("login", "a"), 1);
  assert.equal(await go("login", "a"), 2);
  assert.equal(await go("login", "b"), 1);
  assert.equal(await go("signup", "a"), 1);
  assert.equal(await go("login", "a", now + 60_000), 1);
  assert.ok([...model.docs.keys()].every((k) => /^[a-f0-9]{64}$/.test(k)), "only hashes are stored");
});

test("says how long is left, and retries when two requests create the counter at once", async () => {
  const now = 1_800_000_000_000 + 15_000;
  const r = await hit("login", "a", { windowSec: 60, now, model: fakeModel({ failFirst: true }) });
  assert.deepEqual(r, { count: 1, retryAfter: 45 });
});

test("uses Netlify's address header, not one the caller can set", () => {
  const req = { headers: { "x-nf-client-connection-ip": "1.1.1.1", "x-forwarded-for": "9.9.9.9" }, socket: {} };
  assert.equal(clientIp(req), "1.1.1.1");
});
