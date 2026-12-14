# GeoQuest Bulgaria · Stage 4

Stage 4 was integrated on top of the Google Street View release (`9799e21`).
The review archive was prepared against `f9ee22e`. Its patch was compared with
GitHub main instead of being applied. GitHub main already had the shared account
and admin routes, protected role grants, draft management and leaderboard
moderation. The Stage 4 branch also includes the upstream interface merge
`9824e77`, which reached main during integration.

## School walkthrough

1. From the homepage, start either Classic or No Move, place a guess on Google
   Maps, finish five rounds, view the summary and play again.
2. Open **Account** to register, sign in, set an optional public username, check
   saved scores and sign out. An eligible score can appear on the public leaderboard.
3. Sign in as an administrator and open **Admin panel** from the account dialog or
   go to `/admin.html`. Create a draft with a name, coordinates and environment.
   Use the name-prefix search and status filter to find and edit it. Try example
   coordinates from your own data or an independent source. The editor accepts
   decimal dots and commas and up to five decimal places.
4. Choose **Verify**. The browser uses the existing Maps JavaScript API key to
   check for Google outdoor coverage within 150 m, using the same lookup as the
   game. No suitable coverage leaves the entry as a draft. After verification,
   choose **Publish**. **Unpublish** returns the record to draft for editing,
   verification or deletion.
5. Search for a player in **Leaderboard moderation**. Confirm **Hide**, check the
   public leaderboard and the player's private history, then confirm **Restore**.
6. Repeat in English and Bulgarian on desktop and a 320 px viewport. Try the
   administrator URL while signed out and as an ordinary player.

## Database and Google Maps handling

- A trusted Supabase operator grants access by inserting the signed-in user's UUID
  into `geoquest_private.catalog_admins`. Removing that row revokes subsequent
  database actions immediately. The existing permission check authorizes catalog
  changes and leaderboard moderation. The browser uses the publishable key and
  the signed-in user's session.
- The additive `20261214112733_google_location_catalog.sql` migration creates a
  typed editorial catalog with RLS. Guests and ordinary players see only
  published rows. Administrators can edit and delete drafts. The database checks
  role, current status and row revision for transitions, and direct client
  writes to the status column are denied. Verification is an administrator's
  editorial approval following the browser lookup, without a provider-issued
  attestation. Switch a location back to draft before editing reviewed data.
- Enter editorial coordinates and names from an independent source. The app
  stores the submission and workflow status. It discards the Google response
  after the coverage check. It never writes Google panorama IDs, returned
  coordinates, imagery or links to the catalog. Gameplay resolves the Street View
  panorama on demand and Google renders its attribution. Terms and privacy are
  accessible from the shared footer. [Maps JavaScript API policies](https://developers.google.com/maps/documentation/javascript/policies)
- Published records supplement the bundled starting pool from the next new game.
  The bundled pool is also the fallback when the catalog is empty or unavailable.
  Existing games retain their pool and starting points. Unpublishing withdraws a
  catalog entry. A coincident built-in seed remains part of the bundled fallback.
- The older database catalog remains available to earlier builds. The new
  dashboard and game read the Google catalog, and the migration leaves profiles,
  accounts, game history and the leaderboard functions intact.

## Staging and release

- For a fresh, isolated Supabase project, apply the repository migrations in
  filename order after Supabase Auth is set up. Set the three browser variables
  from `.env.example`. Use a Google Maps JavaScript API key restricted to the
  staging origin, exact staging Supabase Auth redirect URLs, and disposable
  administrator and player accounts.
- For production, the read-only migration history on 14 December 2026 already
  included admin and moderation under versions `20261214082507` and
  `20261214082510`, and the separately recorded
  `20261214085830_geographic_difficulty_rulesets`. Those version records differ
  from some repository filenames. Review migration history before release and
  apply only the new Google catalog migration. Do not replay old migrations or
  reset the database.
- Production changes are pending approval. After approval, apply the additive
  migration before deploying the integrated frontend. Use the existing restricted
  Google key, Supabase settings and Netlify build command `npm run build` with
  publish directory `dist`. Run the provider and account walkthrough with
  consenting test accounts before recording the school demonstration.

See [TESTS.md](TESTS.md) for what was verified and what remains.
