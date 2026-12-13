// Copies MapLibre's web worker into an app's public/ folder.
// MapLibre resolves its worker relative to its own module URL, which no
// longer exists once Next.js bundles it — so we serve it statically and
// point MapLibre at it with setWorkerUrl("/maplibre/maplibre-gl-worker.mjs").
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";

const require = createRequire(import.meta.url);
const dist = join(dirname(require.resolve("maplibre-gl/package.json")), "dist");
const target = resolve(process.argv[2] ?? "public/maplibre");
mkdirSync(target, { recursive: true });
copyFileSync(join(dist, "maplibre-gl-worker.mjs"), join(target, "maplibre-gl-worker.mjs"));
console.log(`maplibre worker → ${target}`);
