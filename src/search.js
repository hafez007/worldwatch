import { STATES } from './states.js';

// One spelling for each thing people type several ways: "I-5", "i 5"; "CA-17", "SR 17"; "Mt.", "Mount".
const routes = new RegExp(`\\b(?:sr|hwy|route|${Object.keys(STATES).join('|').toLowerCase()})[\\s-]+(?=\\d)`, 'g');
const squash = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  .replace(/\bmt\b\.?/g, 'mount').replace(/\bst\.(?= )/g, 'st')
  .replace(/\b(i|us)[\s-]+(?=\d)/g, '$1').replace(routes, 'sr');

// 0 is no match. Whole states count most, then places, then names, then the middle of a word.
function scoreWord(word, { name, place, state }) {
  const code = STATES[word.toUpperCase()]?.toLowerCase();
  if (code && code === state) return 5;
  if (word === state) return 5;
  const safe = word.replace(/[^\p{L}\p{N}]/gu, '\\$&');
  const end = /\d$/.test(word) ? '(?!\\d)' : ''; // I-5 is not I-580
  const start = new RegExp(`(?<![\\p{L}\\p{N}])${safe}${word.length <= 2 ? '(?![\\p{L}\\p{N}])' : end}`, 'u');
  if (start.test(place)) return 4;
  if (start.test(name)) return 3;
  return word.length > 2 && new RegExp(safe + end, 'u').test(`${name} ${place}`) ? 1 : 0;
}

export function createSearch(cameras) {
  const entries = cameras.map((camera) => {
    const place = squash(camera.place);
    return { camera, name: squash(camera.name), place, state: place.split(', ').pop() };
  });
  return (query) => {
    const words = squash(query).split(/[\s,]+/).filter(Boolean);
    const [, code] = query.match(/\b([a-z]{2})[\s-]+\d/i) ?? [];
    if (code && STATES[code.toUpperCase()]) words.push(code.toLowerCase()); // CA-17 is route 17 in California only
    if (!words.length) return [];
    const hits = [];
    for (const entry of entries) {
      let total = 0;
      for (const word of words) {
        const score = scoreWord(word, entry);
        if (!score) { total = 0; break; }
        total += score;
      }
      if (total) hits.push([total, entry.camera]);
    }
    return hits.sort((a, b) => b[0] - a[0]).map(([, camera]) => camera); // sort keeps list order within a score
  };
}
