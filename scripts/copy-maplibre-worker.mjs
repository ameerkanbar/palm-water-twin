// MapLibre GL 6 loads its web worker from a separate file. Bundlers don't
// copy it, so we serve it from /public. Runs before `dev` and `build`.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const packageDir = dirname(require.resolve("maplibre-gl/package.json"));

mkdirSync("public", { recursive: true });
copyFileSync(
  join(packageDir, "dist", "maplibre-gl-worker.mjs"),
  join("public", "maplibre-gl-worker.mjs"),
);
