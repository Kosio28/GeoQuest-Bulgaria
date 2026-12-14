# Google Street View gameplay

## Location selection

`src/data/google-location-seeds.json` contains coordinate-only hints copied from
the previous in-country location pool. Provider IDs and image metadata are not
included. A hint is not treated as an available Google panorama: gameplay asks
`StreetViewService.getPanorama()` for the nearest official outdoor panorama within
150 metres, then checks that Google's returned position is inside the Natural Earth Bulgaria
boundary before the round can start.

The picker preserves a shuffled queue, balances broad geographic regions, avoids
recent locations, and requires at least 1.5 km between starts in a game. Failed
lookups are not recorded as played. Service and authorization errors stop the
round load and show a retry. Each attempt to load a round tries up to eight hints.
The browser persists only the original seed history between visits.
Gameplay reads published editorial coordinates from the Supabase Google
location catalog once per game. These are added to the bundled pool. If the
catalog is empty or unavailable, the bundled hints keep the game playable.
An administrator checks current outdoor coverage before publishing a location.
Gameplay still resolves an official panorama on demand because availability
can change. See [Stage 4 review](STAGE_4_REVIEW.md) for the catalog workflow.

## Reuse and billing

The game shares one Maps JavaScript API loader and one `StreetViewService`. It
creates one `StreetViewPanorama` and one guessing `Map` for the lifetime of the
page. It reuses both across rounds, results, replay, and mode changes. Google
documents dynamic Street View billing per panorama object instantiation and map
billing per map load; dragging, zooming, or changing the panorama does not create
another panorama object. See [Street View rendering](https://developers.google.com/maps/documentation/javascript/streetview)
and [Google Maps Platform billing FAQ](https://developers.google.com/maps/faq#how-are-map-loads-counted-on-google-maps-platform).

## Verification limits

Unit tests cover the Bulgarian seed set, persisted rotation, geographic exclusions,
scoring and round progression. The Google Maps API requires the restricted browser
key and live network access for an end-to-end imagery check. A successful build or
fixture test does not establish that Google currently has Street View imagery at
each seed. Street View coverage, returned panorama positions and browser key
restrictions must be checked against the live provider separately.
