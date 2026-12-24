# Worldwatch

A 3D globe of public live data: California highway cameras, weather radar and satellites.

- Click a camera dot to watch it. Green dots have live video, amber dots a refreshing still.
- **Add to wall** pins up to six cameras above the layer bar. **Save** keeps a camera in your saved list. Both stay in your browser.
- Double-click a camera view for full screen.

## Run it

Needs Node 22 or later.

```sh
npm install
npm run data   # download the camera list and satellite orbits
npm run dev
```

`npm test` runs the data tests and `npm run build` writes the site to `dist/`.

## Publish it

1. In the repository, open **Settings > Pages** and set **Source** to **GitHub Actions**.
2. Push to `main`, or run the **Deploy** workflow by hand.

On a free GitHub plan, Pages needs a public repository. The workflow also runs every six hours to refresh the data. If a feed is down, the deploy stops and the last good site stays up. GitHub pauses scheduled workflows after 60 days without activity in a public repository.

## Data

| Layer | Source |
| --- | --- |
| Cameras | [Caltrans CWWP2](https://cwwp2.dot.ca.gov/) |
| Weather radar | [RainViewer](https://www.rainviewer.com/) (free for personal use) |
| Satellites | [CelesTrak](https://celestrak.org/) |
| Imagery and labels | Esri |
| City lights | NASA GIBS |

Only cameras that a public agency publishes on purpose belong here. To add a source, write a normalizer in `scripts/normalize.mjs` that returns the same camera fields and call it from `scripts/fetch-data.mjs`.
