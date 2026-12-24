// Cesium loads its workers and textures at runtime, so they are served as static files.
import { cp, rm } from 'node:fs/promises';

const from = new URL('../node_modules/cesium/Build/Cesium/', import.meta.url);
const to = new URL('../public/cesium/', import.meta.url);

await rm(to, { recursive: true, force: true });
for (const dir of ['Assets', 'ThirdParty', 'Widgets', 'Workers']) {
  await cp(new URL(dir, from), new URL(dir, to), { recursive: true });
}
