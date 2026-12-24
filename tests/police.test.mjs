import assert from 'node:assert/strict';
import test from 'node:test';
import { parseChp } from '../scripts/chp.mjs';
import { createFlashDetector } from '../src/flash.js';

const log = (id, latlon) => `<Log ID = "${id}"><LogTime>"Dec 23 2026  9:53PM"</LogTime><LogType>"1183-Trfc Collision-Unkn Inj"</LogType><Location>"I110 N / Gage Ave"</Location><Area>"South LA"</Area><LATLON>"${latlon}"</LATLON><LogDetails><details><IncidentDetail>"PLATE 7ABC123"</IncidentDetail></details></LogDetails></Log>`;

test('keeps type, place and time but never the dispatch notes', () => {
  const out = parseChp(`<State>${log('A1', '33982000:118281000')}${log('A2', '0:0')}<Log ID="cut">`);
  assert.deepEqual(out, [{
    id: 'A1', type: 'Trfc Collision-Unkn Inj', place: 'I110 N / Gage Ave', area: 'South LA',
    time: 'Dec 23 2026 9:53PM', lat: 33.982, lon: -118.281,
  }]);
  assert.ok(!JSON.stringify(out).includes('PLATE'));
});

// Paints a dark frame with optional coloured blocks.
const frame = (...blocks) => {
  const width = 320, height = 180, data = new Uint8ClampedArray(width * height * 4).fill(30);
  for (const [x0, y0, size, rgb] of blocks) {
    for (let y = y0; y < y0 + size; y++) for (let x = x0; x < x0 + size; x++) data.set(rgb, (y * width + x) * 4);
  }
  return { data, width, height };
};
const run = (paint, seconds = 14) => {
  const push = createFlashDetector();
  let best = 0;
  for (let t = 0; t < seconds * 1000; t += 110) best = Math.max(best, push(frame(...paint(t)), t));
  return best;
};
const BLUE = [40, 60, 255];

test('flags flashing blue lights', () => {
  assert.equal(run((t) => (Math.floor(t / 250) % 2 ? [[104, 84, 4, BLUE]] : [])), 1);
});
test('ignores steady blue signs, headlights, brake lights and passing blue cars', () => {
  assert.ok(run(() => [[100, 80, 12, BLUE]]) < 0.5);
  assert.equal(run((t) => (Math.floor(t / 250) % 2 ? [[100, 80, 6, [255, 255, 255]]] : [])), 0);
  assert.equal(run((t) => (Math.floor(t / 250) % 2 ? [[100, 80, 6, [255, 30, 30]]] : [])), 0);
  assert.ok(run((t) => [[Math.floor(t / 25), 80, 8, BLUE]]) < 0.7);
});
test('ignores whole-picture glitches', () => {
  assert.equal(run((t) => (Math.floor(t / 250) % 2 ? [[0, 0, 180, BLUE]] : [])), 0);
});
