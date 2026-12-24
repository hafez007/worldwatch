# Worldwatch

A 3D globe of public live data: official cameras across the United States, California police incidents, weather radar and satellites.

- Click a camera dot to watch it. Green dots have live video, amber dots a refreshing still.
- **Add to wall** pins up to six cameras above the layer bar. **Save** keeps a camera in your saved list. Both stay in your browser. Phones play one wall camera live and show stills for the rest, to save memory.
- Double-click a camera view for full screen.
- Zoom with the mouse wheel, a trackpad pinch, a double-click, the **+** and **-** buttons or the same keys. Arrow keys pan.
- **Traffic** draws road lines. Live speeds need a free [TomTom](https://developer.tomtom.com/) key, which you paste into the site and which stays in your browser.
- **Police** shows active California Highway Patrol incidents as blue dots.

### Cop meter

The open camera and live cameras on the wall (on phones, just the open camera) are checked for flashing blue lights, right in the browser. A camera that shows them turns blue on the map for ten minutes.

It is a hint, not proof. It only watches cameras you have open, it cannot recognise a police car without its lights on, and blue-looking signals or signs can fool it. On 28 real night clips it raised one false alarm. It caught 27 of 28 when parked flashing lights were painted into the same clips, but missed most that were moving. It needs about eight seconds to be sure, and it has not been measured on real police lights.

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

On a free GitHub plan, Pages needs a public repository. The workflow also runs every six hours to refresh the data. If one camera feed fails or shrinks sharply, its last published list is kept for up to seven days, with a warning on the run. If Caltrans or the satellites are badly broken, or the published lists cannot be read, the deploy stops and the last good site stays up. GitHub pauses scheduled workflows after 60 days without activity in a public repository.

To show live traffic speeds to every visitor, add a repository secret named `TOMTOM_KEY`. Anyone can then read that key from the site, so restrict it to your site's address if TomTom lets you.

The **CHP incidents** workflow runs every ten minutes, though GitHub often runs scheduled jobs late. It saves the type, place and time of each incident to the `live-data` branch, and leaves out dispatch notes because they can contain personal details.

## Data

Camera credits, as the site shows them:

| Cameras | Credit | List from |
| --- | --- | --- |
| California roads | Caltrans | [Caltrans CWWP2](https://cwwp2.dot.ca.gov/) |
| Rivers | U.S. Geological Survey | [USGS NIMS](https://api.waterdata.usgs.gov/nims/v0/cameras) |
| Volcanoes | USGS Volcano Hazards Program | [VolcView](https://volcview.wr.usgs.gov/) |
| Ocean buoys | NOAA National Data Buoy Center | [NDBC BuoyCAMs](https://www.ndbc.noaa.gov/buoycams.shtml) |
| Washington roads | Washington State DOT | [WSDOT](https://wsdot.wa.gov/) |
| Delaware roads | Delaware DOT | [DelDOT](https://deldot.gov/) |
| Alabama roads | Alabama DOT, list by OpenTrafficCamMap | [OpenTrafficCamMap](https://github.com/AidanWelch/OpenTrafficCamMap) (list is MIT licensed) |
| Hawaii roads | Hawaii DOT, list by OpenTrafficCamMap | OpenTrafficCamMap |
| Indiana roads | Indiana DOT, list by OpenTrafficCamMap | OpenTrafficCamMap |
| Kentucky roads | TRIMARC Kentucky, list by OpenTrafficCamMap | OpenTrafficCamMap |
| Ohio roads | Ohio DOT, list by OpenTrafficCamMap | OpenTrafficCamMap |
| Tennessee roads | Tennessee DOT, list by OpenTrafficCamMap | OpenTrafficCamMap |
| Iowa roads | Iowa Department of Transportation, CC BY 4.0 | [Iowa DOT open data](https://data.iowadot.gov/) |
| Austin roads | City of Austin, Texas, public domain | [Austin open data](https://data.austintexas.gov/Transportation-and-Mobility/Traffic-Cameras/b4k4-adkb) |
| National parks | National Park Service | Built-in list, [NPS webcams](https://www.nps.gov/) |
| Great Lakes | NOAA Great Lakes Environmental Research Laboratory | Built-in list, [GLERL](https://www.glerl.noaa.gov/) |
| Vegetation | PhenoCam Network, CC BY 4.0 | [PhenoCam](https://phenocam.nau.edu/) |

Buoy and volcano cameras outside the United States, its territories and its waters are left out. A source whose pictures do not load when the data is built falls back to its last published list, or is left out.

Other layers:

| Layer | Source |
| --- | --- |
| Police incidents | [California Highway Patrol](https://cad.chp.ca.gov/) |
| Road lines | Esri |
| Live traffic speeds | [TomTom](https://developer.tomtom.com/), with your own key |
| Weather radar | [RainViewer](https://www.rainviewer.com/) (free for personal use) |
| Satellites | [CelesTrak](https://celestrak.org/) |
| Imagery and labels | Esri |
| City lights | NASA GIBS |

Only cameras that a public agency or research network publishes on purpose belong here. To add a source, add a parser and an entry to `scripts/sources.mjs` or `scripts/sources-more.mjs`; the parser returns the same camera fields as the others.
