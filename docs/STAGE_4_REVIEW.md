# GeoQuest Bulgaria Stage 4 review

The review starts from GitHub main at `f9ee22e2e18a9a4b2b72fe0642f6186c520f0d93`. The two candidate patches are integrated. The existing game keeps Classic and No Move, five difficulty settings, and distance-based scoring.

## Review flows

- Open the homepage and launch a game from **Start game**. Guess on the map, review the round, then complete five rounds and replay.
- Open **Account** to register, sign in, edit the public display name, check personal scores, and sign out. Display names appear on the public leaderboard after an eligible game.
- Open **Admin panel** from the authorized user's account or go to `/admin.html`. Catalog management supports status counts, ID prefix search, status filters, draft creation and editing, and confirmed deletion. Moderation supports finding players by username or ID prefix, filtering by visibility, and confirmed hide or restore. A hidden player's private history remains available to that player.
- Use **BG / EN** on the homepage, while a round or results screen is active, and on the admin and leaderboard pages.

## Configuration for a real staging project

Use a Vite build configured with a restricted Google Maps JavaScript API browser key, a Supabase project URL, and a Supabase publishable key. Configure exact Supabase Auth redirects for the staging site. Keep privileged credentials in the provider dashboards or an operator-only environment. See `.env.example` for names.

Apply the migrations in timestamp order to an isolated staging project. The schema assumes Supabase Auth already exists. An operator grants the staging admin role by inserting that account's UUID into `geoquest_private.catalog_admins`. Use two separate ordinary demo accounts to verify isolation. Seed verified catalog entries through the existing provider checks and maintenance workflow. Draft changes made through the panel go live in the playable server catalog only after trusted provider verification. On connection failure the game can use a cached or bundled catalog. Existing rounds retain their starting location.

After making a build with staging credentials, check confirmation email delivery, positive and negative sign-in, user isolation, admin role grant and revocation, real Google Street View imagery and navigation, save and reload, and language switching in a fresh browser profile. Use the existing review package's recording outline once these checks pass. Credentials for the teacher belong in a separate private handoff.

## Verification

Run `npm test` and `npm run build`. The tests use isolated PostgreSQL for database policies and include real owner-only reads, score submission, profile updates, catalog authorization, and leaderboard moderation. The review bundle contains separate browser results and the reproducible browser fixture. The fixture uses synthetic panoramas and replays Auth and REST behavior over an in-memory PostgreSQL instance.

## Production rollout

Netlify builds the project with `npm run build` and serves `dist`. Set the three variables listed in `.env.example` for the Production context with Builds scope. Vite embeds these browser settings at build time, so publish a fresh build after changing them.

The production Supabase project already contained personal score history, the global leaderboard, and the verified catalog. The Supabase management API recorded the remaining migrations at application time:

| Repository migration | Production migration record |
| --- | --- |
| `20261124183303_gameplay_settings` | `20261214082458_gameplay_settings` |
| `20261124185830_verified_location_catalog` | `20261124190446_verified_location_catalog` |
| `20261213182500_location_catalog_admin` | `20261214082507_location_catalog_admin` |
| `20261213183000_leaderboard_moderation` | `20261214082510_leaderboard_moderation` |

Compare these records before running a migration push against production. The schema snapshot is for fresh projects. Provision the admin role only for a designated account. Use a dedicated test identity and keep test scores out of the public leaderboard.
