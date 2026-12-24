// Writes active CHP incidents to the file named on the command line.
import { writeFile } from 'node:fs/promises';
import { parseChp } from './chp.mjs';

const res = await fetch('https://media.chp.ca.gov/sa_xml/sa.xml', { signal: AbortSignal.timeout(30_000) });
if (!res.ok) throw new Error(`CHP feed: HTTP ${res.status}`);
const incidents = parseChp(await res.text());
if (!incidents.length) throw new Error('CHP feed had no usable incidents');
await writeFile(process.argv[2], JSON.stringify({ generated: new Date().toISOString(), incidents }));
console.log(`${incidents.length} incidents`);
