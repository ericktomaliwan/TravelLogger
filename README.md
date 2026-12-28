# TravelLogger

A personal Next.js travel route editor. The first visit opens an editable six-stop trip in the Philippines.

## Run locally

Use a current LTS version of Node.js with npm. Install dependencies and start the app from the project directory.

```sh
npm ci
npm run dev -- --hostname 127.0.0.1
```

Open [TravelLogger](http://127.0.0.1:3000). No API key, account or database is needed. Use the same browser and origin each time to access the saved trip. The map uses WebGL and loads its tiles online.

## Optional higher-resolution imagery

TravelLogger uses EOX worldwide by default. To see how much extra detail is available for your destinations, check [MapTiler Satellite coverage](https://docs.maptiler.com/schema-raster/satellite/). Resolution and capture dates vary by location.

The optional layer uses MapTiler Satellite v2 for city close-ups in the editor, preview and MP4. Before enabling it, confirm that your plan covers making and publishing these videos with a custom app. Check [current pricing](https://www.maptiler.com/cloud/pricing/) and the [limited video terms](https://www.maptiler.com/terms/cloud/). Keep the on-screen attribution. MapTiler receives tile requests directly from the browser, which count toward your account usage.

1. Create a separate [browser key](https://docs.maptiler.com/guides/developer/credentials/api-key/) restricted to your app's HTTP origin. For the local address above, use `127.0.0.1`. The key is visible to browsers, so use a restricted public key only.
2. Set `NEXT_PUBLIC_MAPTILER_VIDEO_KEY` in `.env.local` and restart the development server. Rebuild for production.
3. Choose **Satellite HD** and zoom to a street or preview a short walk. The globe and wide shots still use EOX. Remove the key and restart to return to the free source.

## Make a trip

1. Choose **Route → … → New trip** to start fresh. Click the trip title to rename it.
2. Start typing a street address with city and country, then select the correct match. Press Enter or **+** to search right away. For precise coordinates, enter latitude first, for example `-33.8572, 151.2151`. You can also choose **Drop pin** and click the map.
3. Drag a marker to adjust its coordinates. Click the marker to change its name, address or coordinates, or to remove it. Picking a suggested address fills in the coordinates. Switch to **Streets** for street-level detail.
4. Drag the six-dot handle to reorder a stop. With the keyboard, focus the handle, press Space, use the arrow keys and press Space again. Use the vehicle icon to choose **Plane**, **Boat**, **Car**, **Train** or **Walking** for the trip to the next stop. To visit a place again, choose **… → Duplicate place** and move the copy to where you return.
5. Use the map’s play button for a quick overview, or click **Preview** in the header to watch the portrait movie. Press Escape to return to editing.

### Longer routes

- Open **Jump to** and enter a name, address or stop number. Each visit has its own number. Use the arrow keys to choose a match and press Enter to show it on the map. This search stays in your browser.
- The list button beside **Jump to** switches between the route timeline and compact view. The browser remembers your choice. Both views let you change transport and follow the current stop during playback.
- Choose **… → Move to position** on a stop to enter its new number or choose **First** or **Last**. Check where it will land, then choose **Move place**. You can undo the move.

### Walking and driving

Choose **Walking** under the starting place. The map shows a pedestrian and a dotted line. Choose **Route → … → Follow walking paths** for estimated routes along streets and footpaths. Cars have their own **Follow roads by car** setting. Both settings start off. Turn them on independently. The [worldwide FOSSGIS routing service](https://routing.openstreetmap.de/about.html) uses OpenStreetMap data, so coverage varies by location.

Wait for route lookups to finish before opening **Preview**. The map, totals and MP4 use each available route and its distance. A **no path** or **no road** message means the app uses a direct line instead. Stops too close to distinguish after rounding also use a direct line. The estimates include short links between the pins and the mapped path. Driving routes can include car ferries.

## Save a trip as a file

Choose **Route → … → Export as JSON** to download the trip with its places, transport types and any saved road routes. Use the file as a backup, or to move the trip to another browser. It contains exact coordinates, so take care when you share it.

**Import from JSON** checks the file, then asks before it replaces a trip that has places. Undo brings the old trip back until you reload. If a file can't be used, a message says what is wrong and your trip stays as it is.

You can also write a file by hand. Only `name`, `lat` and `lng` are needed for each place. `mode` can be `plane`, `boat`, `car`, `train` or `walking` and is `car` if left out. `address` and a two-letter `country` code are optional.

```json
{
  "name": "Japan",
  "stops": [
    { "name": "Tokyo", "lat": 35.6812, "lng": 139.7671, "country": "JP", "mode": "train" },
    { "name": "Kyoto", "lat": 34.9858, "lng": 135.7588, "country": "JP" }
  ]
}
```

A file can hold up to 500 places. Your map style, units and routing settings are not part of it.

Keep personal trip files and video downloads in `exports/` or outside the project. Git ignores `exports/` and trip JSON files saved at the project root.

## Export a travel video

Choose **Preview → Download MP4**. The player renders the trip as a silent, 1080 × 1920, 30 fps H.264 video. It starts with a globe, follows each leg on tilted satellite imagery, then shows the trip totals. Preview speed changes the length of the export.

To fit a set time, open the length menu beside the download button and choose 5, 10, 20 or 30 seconds, or enter a custom length from 3 to 180 seconds. The preview and export then take exactly that long. The legs absorb most of the speed-up, so the opening and end card stay readable. When stops pass quickly, the camera pulls back and moves smoothly between them. A length longer than the trip slows it down. The editor’s map style and zoom do not affect the movie.

Each place name appears on the way to its stop and stays up for about 1.5 seconds after arrival, whatever the speed, unless its place leaves the view or a newer name needs the space. When stops are less than about half a second apart, names go sooner so they don’t pile up. Below about an eighth of a second, only the first and last names show, on the end card.

### When you share a video

Keep both map credits visible, and add this line to the video description or caption:

```text
Map data © OpenStreetMap contributors, openstreetmap.org/copyright
```

The satellite credit stays on screen throughout, because [EOX requires it](https://cloudless.eox.at/documentation/faq) on the video itself. The OpenMapTiles and OpenStreetMap credit shows with the end card for at least two seconds.

### Good to know

Use a browser that supports WebGL 2 and H.264 encoding through WebCodecs, such as a recent desktop Chrome on localhost. Keep the tab open until the download starts. Rendering waits for the map images needed by each frame, so the first export can take a few minutes. Video encoding happens on the device.

The end card counts unique places and legs. Repeated visits with the same name and coordinates count once. Only countries returned for address matches or included in the sample count toward the country total. Manual pins have no country lookup.

The map connects points with illustrative paths. Distances are calculated along the Earth's surface between coordinates. They do not follow flight paths, railways or ferry lanes.

Times refer to the animation. The map overview and portrait video have separate timelines.

One current trip, its road routes and your map, road and distance preferences are saved in this browser’s local storage. Starting a new trip or loading the sample replaces the current one. Undo and redo history covers up to 50 changes and resets on reload. Clearing site data removes the trip, so export it as JSON to keep a copy.

## Services and privacy

- Address lookups run while you type, after a short pause and at least three characters, or when you press Enter. The Next.js handler forwards the text to [Photon](https://github.com/komoot/photon#demo-server), which searches [OpenStreetMap](https://www.openstreetmap.org/copyright) data. Up to 100 sets of results are cached in server memory for one hour. The handler allows at most one new upstream lookup every 1.1 seconds per process, and the editor waits its turn. For a private address, place a pin or enter coordinates to skip geocoding.
- The public Photon demo is intended for very occasional searches and has no uptime guarantee. For regular traffic, run your own instance and set `PHOTON_URL` in `.env.local` to the full endpoint such as `http://127.0.0.1:2322/api/`. Restart Next.js after changing the variable.
- When you enable routing, the Next.js handler sends just the endpoint coordinates for the enabled modes to the [routing server run by FOSSGIS](https://routing.openstreetmap.de/about.html), which logs requests. Coordinates are rounded to three decimal places for driving (about 100 m) and four for walking (about 10 m). Routes are saved with the trip. The shared queue limits new requests to 10 per minute under the [service terms](https://www.fossgis.de/arbeitsgruppen/osm-server/nutzungsbedingungen/). For private [OSRM](https://project-osrm.org/) servers, set `ROUTING_URL` and `WALKING_ROUTING_URL` separately in `.env.local` to the driving and pedestrian endpoints. Restart Next.js after changes. Each unset profile uses its public server when enabled.
- MapLibre GL requests tiles covering the visible area directly from [OpenFreeMap](https://openfreemap.org/) and [EOX](https://cloudless.eox.at/documentation/faq). The satellite view uses the [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) EOxCloudless 2016 mosaic by EOX IT Services GmbH, containing modified Copernicus Sentinel data from 2016 and 2017. The editor adjusts colors and adds a water overlay. The globe uses a local copy of the same EOX imagery at world scale in `public/earth-2016.jpg`. Streets, labels and water use OpenMapTiles and OpenStreetMap data. For the credits in exported videos, see [When you share a video](#when-you-share-a-video).

## Verification

```sh
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium --only-shell
E2E_PRODUCTION=1 npm run test:e2e
```

Playwright uses an isolated Chromium profile. Interaction tests use fixtures for map and address responses. The layout and map style checks use real map tiles and require internet access.

To recreate the sample and verify frame rate, codec, resolution and duration, run `RENDER_SAMPLE=1 E2E_PRODUCTION=1 npm run test:e2e -- film.spec.ts` after building. It writes the MP4 under `exports/`. Use `city.spec.ts` in the same command to check a dense city trip against real map images.

To test the optional imagery without using a real key, set `NEXT_PUBLIC_MAPTILER_VIDEO_KEY=local-simulation` for both the build and the `imagery.spec.ts` test. The test intercepts all requests to MapTiler. Rebuild without the placeholder afterwards.
