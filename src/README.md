# GeoQuest source

- `play.ts` connects the five-round game to the viewer, guessing map, and results screen.
- `game.ts` contains round state, distance, and scoring independent of the UI.
- `google-guess-map.ts` renders the reusable Google guessing map and result overlays.
- `google-maps.ts` shares one Maps JavaScript API loader between Street View and the guessing map.
- `panorama.ts` finds in-country Street View coverage and reuses a single interactive panorama per page.
- `locations.ts` supplies Bulgarian coordinate hints and preserves region-balanced selection.
- `boundary.ts` checks returned panorama positions against the Bulgarian polygon in `data/bulgaria.json`.

See [setup](../README.md#setup-and-development-tools) and the [Google Street View implementation notes](../docs/GOOGLE_STREET_VIEW.md).

