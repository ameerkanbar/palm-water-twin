// The palm crown finder used by "Count the palms". Run: npm run test:sat
import assert from "node:assert/strict";
import test from "node:test";
import { findPalms } from "../../src/lib/palmCount.ts";

const SAND = [214, 196, 160];
const CROWN = [42, 78, 46];

/** A sandy image with dark green crowns of radius 7 px at the given centres. */
function image(width, height, centres) {
  const rgba = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const crown = centres.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 <= 49);
      rgba.set([...(crown ? CROWN : SAND), 255], (y * width + x) * 4);
    }
  }
  return rgba;
}

function grid(columns, rows, spacing, offset = 12) {
  const centres = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < columns; c++) centres.push([offset + c * spacing, offset + r * spacing]);
  return centres;
}

test("one mark for each crown in rows 16 px apart, the usual spacing at 0.55 m", () => {
  const centres = grid(8, 6, 16);
  const palms = findPalms(image(140, 110, centres), 140, 110, null);
  assert.equal(palms.length, centres.length);
  for (const [x, y] of palms) assert.ok(centres.some(([cx, cy]) => Math.hypot(x - cx, y - cy) <= 2));
});

test("bare sand has no palms", () => {
  assert.equal(findPalms(image(80, 80, []), 80, 80, null).length, 0);
});

test("only crowns inside the plot outline are counted", () => {
  const centres = grid(8, 6, 16);
  const width = 140;
  const height = 110;
  const inside = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) for (let x = 0; x < 70; x++) inside[y * width + x] = 1;
  const palms = findPalms(image(width, height, centres), width, height, inside);
  assert.equal(palms.length, centres.filter(([x]) => x < 70).length);
});

test("a shadow-dark but grey patch is not a palm", () => {
  const rgba = image(60, 60, []);
  for (let y = 20; y < 34; y++) for (let x = 20; x < 34; x++) rgba.set([70, 70, 78, 255], (y * 60 + x) * 4);
  assert.equal(findPalms(rgba, 60, 60, null).length, 0);
});
