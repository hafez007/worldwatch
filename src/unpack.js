// Turns the packed rows from scripts/normalize.mjs back into camera objects.
export const unpackCameras = (sources) => sources.flatMap((s) =>
  s.rows.map(([id, name, place, lat, lon, image, video, refresh]) => ({
    id, name, place, lat, lon, refresh,
    image: image === 0 ? null : s.image + image,
    video: video === 0 ? null : s.video + video,
    source: s.name, sourceId: s.id, kind: s.kind, fit: s.fit,
  })));
