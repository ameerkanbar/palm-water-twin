// Outlines of green areas, for scripts/farms-from-space.mjs. Run: npm run test:sat
import assert from "node:assert/strict";
import test from "node:test";
import { labelAreas, outerRing, signedArea, simplifyRing } from "../../scripts/lib/farm-outlines.mjs";

/** A grid from rows of "#" (green) and "." (sand). */
function grid(rows) {
  const width = rows[0].length;
  const height = rows.length;
  const cells = rows.join("");
  return { width, height, isGreen: (i) => cells[i] === "#" };
}

function ringOf(rows) {
  const { width, height, isGreen } = grid(rows);
  const { labels, areas } = labelAreas(width, height, isGreen);
  return { areas, ring: outerRing(labels, width, height, areas[1]) };
}

test("separate fields get separate labels, with their size and bounds", () => {
  const { width, height, isGreen } = grid(["##..#", "##..#", "....#"]);
  const { areas } = labelAreas(width, height, isGreen);
  assert.equal(areas.length - 1, 2);
  assert.deepEqual({ count: areas[1].count, x0: areas[1].x0, x1: areas[1].x1, y1: areas[1].y1 }, { count: 4, x0: 0, x1: 1, y1: 1 });
  assert.deepEqual({ count: areas[2].count, x0: areas[2].x0, y0: areas[2].y0, y1: areas[2].y1 }, { count: 3, x0: 4, y0: 0, y1: 2 });
});

test("fields touching only at a corner stay apart", () => {
  const { width, height, isGreen } = grid(["#.", ".#"]);
  assert.equal(labelAreas(width, height, isGreen).areas.length - 1, 2);
});

test("a rectangle's outline is its four corners, closed", () => {
  const { ring } = ringOf(["....", ".###", ".###"]);
  assert.equal(Math.abs(signedArea(ring)), 6);
  assert.deepEqual(ring[0], ring.at(-1));
  const simple = simplifyRing(ring, 0.5);
  assert.equal(simple.length, 5);
  assert.equal(Math.abs(signedArea(simple)), 6);
});

test("an L-shaped field keeps all six corners", () => {
  const { ring } = ringOf(["#..", "#..", "###"]);
  assert.equal(Math.abs(signedArea(ring)), 5);
  const simple = simplifyRing(ring, 0.5);
  assert.equal(simple.length, 7);
  assert.equal(Math.abs(signedArea(simple)), 5);
});

test("the outline goes round a hole, not into it", () => {
  const { ring } = ringOf(["###", "#.#", "###"]);
  assert.equal(Math.abs(signedArea(ring)), 9);
});

test("a ragged edge is smoothed within the tolerance", () => {
  const rows = ["##########", "##########", "#########.", "##########"];
  const { ring } = ringOf(rows);
  const simple = simplifyRing(ring, 1.1);
  assert.ok(simple.length < ring.length);
  assert.ok(Math.abs(Math.abs(signedArea(simple)) - 39) <= 1);
});
