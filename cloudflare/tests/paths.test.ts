import { test } from "node:test";
import assert from "node:assert/strict";
import {
  portfolioKey,
  photoKey,
  privateAssetKey,
  validPublicKey,
} from "../media-paths.ts";
test("project-scoped horizontal/vertical and photography keys stay canonical", () => {
  assert.equal(
    portfolioKey("oslo-2026", "horizontal-01.mp4"),
    "portfolio/oslo-2026/horizontal-01.mp4",
  );
  assert.equal(
    portfolioKey("dear-evan-hansen-2026", "vertical-02.webp"),
    "portfolio/dear-evan-hansen-2026/vertical-02.webp",
  );
  assert.ok(validPublicKey(photoKey("new-photograph-2.jpg")));
  for (const key of [
    "portfolio/oslo-2026/../full-show.mp4",
    "portfolio/oslo-2026/vertical-001.mp4",
    "portfolio/oslo-2026/assets/private.mp4",
    "projects/dear-evan-hansen-2026/vertical-01.mp4",
  ])
    assert.equal(validPublicKey(key), false);
  assert.throws(() => portfolioKey("../private", "horizontal-01.mp4"));
  assert.throws(() => photoKey("../secret.jpg"));
  assert.equal(
    privateAssetKey(
      "oslo-2026",
      "00000000-0000-4000-8000-000000000000/film.mp4",
    ),
    "portfolio/oslo-2026/assets/00000000-0000-4000-8000-000000000000/film.mp4",
  );
});
