// Development feasibility model only: no routes, production adapter or publishing hooks.
import { createHash } from "node:crypto";
type Identity = { id: string; etag: string; size: number; type: string };
export type Verification = { identity: Identity; next: number; chunks: string[] };
export type ProbeSource = {
  head(): Promise<Identity | null>;
  range(start: number, end: number, etag: string): Promise<{ etag: string; start: number; end: number; bytes: Uint8Array }>;
};
const same = (a: Identity | null, b: Identity) => a && JSON.stringify(a) === JSON.stringify(b);
export async function verifyStep(source: ProbeSource, state: Verification, chunkSize = 1024 * 1024): Promise<Verification> {
  if (!Number.isSafeInteger(chunkSize) || chunkSize < 1 || chunkSize > 4 * 1024 * 1024 ||
    state.next < 0 || state.next > state.identity.size || !same(await source.head(), state.identity)) throw Error("identity changed");
  if (state.next === state.identity.size) return state;
  const end = Math.min(state.next + chunkSize, state.identity.size) - 1;
  const body = await source.range(state.next, end, state.identity.etag);
  if (body.etag !== state.identity.etag || body.start !== state.next || body.end !== end ||
    body.bytes.length !== end - state.next + 1 || !same(await source.head(), state.identity)) throw Error("range or revision mismatch");
  return { identity: state.identity, next: end + 1,
    chunks: [...state.chunks, createHash("sha256").update(body.bytes).digest("hex")] };
}
export function releaseSnapshot(id: string, verified: Verification[]) {
  if (!/^[a-z0-9-]+$/.test(id) || !verified.length || new Set(verified.map(v => v.identity.id)).size !== verified.length ||
    verified.some(v => v.next !== v.identity.size || !v.chunks.length)) throw Error("incomplete verification");
  return JSON.stringify({ id, assets: verified.map(v => ({ ...v.identity, chunks: v.chunks })) });
}
export class SimulatedReleaseStore {
  snapshots = new Map<string, string>();
  pointer: { id: string; revision: number } | null = null;
  create(id: string, snapshot: string) {
    const prior = this.snapshots.get(id);
    if (prior && prior !== snapshot) throw Error("immutable release conflict");
    this.snapshots.set(id, snapshot);
  }
  activate(id: string, expectedRevision: number | null) {
    if (!this.snapshots.has(id) || (this.pointer?.revision ?? null) !== expectedRevision) throw Error("stale pointer");
    this.pointer = { id, revision: (this.pointer?.revision ?? 0) + 1 };
  }
  // Simulates allowlist-gated delivery. The real handler must also pin the response body.
  async allow(id: string, asset: string, head: Identity | null) {
    if (this.pointer?.id !== id) return false;
    const manifest = JSON.parse(this.snapshots.get(id)!);
    return manifest.assets.some((a: Identity) => a.id === asset && head?.etag === a.etag && head?.size === a.size && head?.type === a.type);
  }
}
