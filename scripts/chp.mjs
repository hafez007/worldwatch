// Parses CHP's incident XML. Only the type, place and time are kept: the dispatch notes
// can hold licence plates and callers' details, so they are never copied.
const clean = (s = '') => s.replace(/&quot;|"/g, '').replace(/&amp;/g, '&').replace(/&apos;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();

export function parseChp(xml) {
  const incidents = [];
  // The feed is sometimes cut off mid-record, so match whole records only.
  for (const [, id, body] of xml.matchAll(/<Log\s+ID\s*=\s*"([^"]*)"\s*>([\s\S]*?)<\/Log>/g)) {
    const field = (tag) => clean(body.match(new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`))?.[1]);
    const [lat, lon] = field('LATLON').split(':').map((n) => Number.parseInt(n, 10) / 1e6);
    if (!(lat > 32 && lat < 42.5 && Math.abs(lon) > 114 && Math.abs(lon) < 125)) continue;
    incidents.push({
      id: clean(id),
      type: field('LogType').replace(/^[\w/]+-(?=\w)/, '') || 'Incident',
      place: field('Location'),
      area: field('Area'),
      time: field('LogTime'),
      lat,
      lon: -Math.abs(lon),
    });
  }
  return incidents;
}
