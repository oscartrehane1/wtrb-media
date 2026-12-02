import test from "node:test";
import assert from "node:assert/strict";
import { verifyStep, releaseSnapshot, SimulatedReleaseStore, type ProbeSource, type Verification } from "./no-copy-feasibility.ts";
test("bounded verification can resume persisted checkpoints and fails on replacement/deletion", async () => {
  const identity = { id: "disposable", etag: "one", size: 8, type: "image/png" };
  let current: typeof identity | null = identity;
  let interrupt = false;
  const source: ProbeSource = { head: async () => current, range: async (start, end) => {
    if (interrupt) throw Error("network interruption");
    return { start, end, etag: current!.etag, bytes: new Uint8Array(end - start + 1) };
  } };
  const initial: Verification = { identity, next: 0, chunks: [] };
  const first = await verifyStep(source, initial, 4);
  interrupt = true;
  await assert.rejects(verifyStep(source, first, 4));
  assert.equal(first.next, 4);
  interrupt = false;
  const complete = await verifyStep(source, JSON.parse(JSON.stringify(first)), 4);
  assert.equal(complete.next, 8);
  assert.throws(() => releaseSnapshot("test", [first]));
  const snapshot = releaseSnapshot("test", [complete]), store = new SimulatedReleaseStore();
  store.create("test", snapshot); store.create("test", snapshot); store.activate("test", null);
  assert.equal(await store.allow("test", "unrelated", identity), false);
  assert.equal(await store.allow("test", "disposable", identity), true);
  store.create("new", releaseSnapshot("new", [complete])); store.activate("new", 1);
  assert.throws(() => store.activate("test", 1), /stale/);
  store.activate("test", 2); // rollback uses immutable prior snapshot
  assert.equal(await store.allow("test", "disposable", identity), true);
  current = { ...identity, etag: "two" };
  await assert.rejects(verifyStep(source, first, 4));
  assert.equal(await store.allow("test", "disposable", current), false);
  current = null;
  await assert.rejects(verifyStep(source, first, 4));
  assert.equal(await store.allow("test", "disposable", current), false);
  assert.ok(store.snapshots.has("new"));
});
