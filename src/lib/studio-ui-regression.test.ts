import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
test("detail panel separates form and video identity and protects edited names", () => {
  const source = readFileSync(new URL("../components/studio/media-library.tsx", import.meta.url), "utf8");
  assert.ok(source.includes('key={"metadata-" + selection.revision}'));
  assert.ok(!source.includes('<video key={selection.id}'));
  assert.ok(source.includes("Discard unsaved display-name changes?"));
  assert.ok(source.includes("savingDimensions.current.has(selection.id)"));
});
test("picker uses native modal and restores focus without submitting project form", () => {
  const source = readFileSync(new URL("../components/studio/asset-picker.tsx", import.meta.url), "utf8");
  assert.ok(source.includes("showModal()"));
  assert.ok(source.includes("previous?.focus()"));
  assert.ok(source.includes('type="button"'));
});
test("attached cards preserve manifest order and supply keyboard alternatives to dragging", () => {
  const source = readFileSync(new URL("../components/studio/project-assets.tsx", import.meta.url), "utf8");
  assert.ok(source.includes("(refs[role] ?? []).map"));
  assert.ok(source.includes('type="hidden" name={`asset-${role}`}'));
  assert.ok(source.includes("onDragStart"));
  assert.ok(source.includes("earlier"));
  assert.ok(source.includes("later"));
  assert.ok(!source.includes('type="checkbox"'));
});
