# GeoQuest Bulgaria

GeoQuest Bulgaria е училищен проект на **Константин и Илиан**, ученици в 10. клас. Идеята е ученици от 5. до 8. клас да упражняват географията на България, като разпознават места по снимки и ги посочват на карта.

## Как ще се играе

1. Виждаш снимка на място в България.
2. Поставяш маркер върху картата и потвърждаваш предположението си.
3. Виждаш правилното място, разстоянието до твоя маркер, спечелените точки и кратък географски факт.
4. След пет рунда получаваш общ резултат.

Планирани са три нива. След две точни предположения поред трудността се повишава с едно ниво, а след две неточни поред се понижава. Предвидени са тренировка с избор на област, регистрация, лична история и класация. За първата версия ще използваме статични снимки с разрешен лиценз.

## Технологии

- **HTML, CSS и JavaScript** за интерфейса и играта.
- **Google Maps JavaScript API** за картата и маркерите. Без настроен ключ играта използва MapLibre и OpenStreetMap.
- **Supabase** за профилите, съхранението на резултатите и правата за достъп.

## Етап 1

Срокът за етапа е **14 ноември 2026 г.** Локално са подготвени проучване на три сходни игри, план, два означени макета, модел на базата с ER диаграма, 12 описания на задачи и чернова на седмичния отчет. По-долу са указанията за текущата версия на играта.

Планираната структура е `docs/` за документацията и макетите, `database/` за модела на данните, `src/` за играта, `tests/` за тестовете и `presentation/` за материалите за защита.

## Play the prototype

The home page now runs a five-round game. Choose **Classic** to follow connected imagery, or **No Move** to stay on the starting panorama. Both modes let you look around and zoom without a time limit. Expand the guessing map, click to place or move your pin, and select **GUESS**. Each round is worth up to 5,000 points; the game summary shows your score, distances, and elapsed time.

The game uses Google Maps for guessing and results when configured. Without a Google key, or if Google Maps fails to start, it uses MapLibre GL JS and the [OpenStreetMap Standard tile service](https://operations.osmfoundation.org/policies/tiles/). The curated Mapillary pool supplies the panoramas in both cases. Starting captures are checked against Mapillary and the Bulgarian boundary before a round starts.

Run **npm test** for distance, scoring, and round progression checks.

## Accounts and score history

Open **Account** to create an account or sign in. Submit the fifth guess while signed in to save your score automatically. **My scores** shows your past games, including the mode, points, and duration. If a save fails, retry from the result screen. The same browser also retries pending scores when the account reconnects. Guest games do not create database records.

To enable accounts in a checkout or deployment:

1. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the project URL and its browser publishable key. Keep privileged keys out of Vite configuration.
2. Apply the migrations in `supabase/migrations/` to that Supabase project if they are not already applied. Signed-in users can read their own history; new scores are saved through a bounded submission RPC. Browser scores remain unverified. See [leaderboard implementation and security limits](docs/LEADERBOARD.md).
3. In Supabase Auth, set the Site URL and allow the exact game URLs for email confirmation redirects, including your local Vite URL for development. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) before opening signup to players outside your Supabase organization.

## Setup and development tools

The TypeScript prototype uses MapillaryJS and Vite. Use Node.js 22.12 or later.

1. Sign in to the [Mapillary developer dashboard](https://www.mapillary.com/dashboard/developers), choose **Register application**, and enable the **READ** scope for public imagery. Copy the application's **Access Token**. Vite makes this client token available to the browser. Keep the client secret and any user access token out of the project.
2. In the project root, beside `package.json`, create or edit `.env.local` and save this line with your actual client access token:

   ```dotenv
   VITE_MAPILLARY_ACCESS_TOKEN=your_client_access_token_here
   ```

   Keep [the example configuration](.env.example) free of credentials. Run `git check-ignore -v .env.local` to verify the ignore rule and `git ls-files -- .env.local` to confirm the file is untracked. The second command should print nothing.
3. Run `npm ci` and then `npm run dev`. Restart Vite if it was running when you saved the token. Open the local URL printed by Vite and select **Play**. For local Mapillary debugging, open `/lab.html` directly; this development tool is not included in production builds.

### Google Maps setup

1. In the Google Cloud project where you created the key, attach billing and enable **Maps JavaScript API**. The map uses browser-side coordinates, pins and lines. Places, Geocoding, Routes, Static Maps and Street View APIs can stay disabled, and no server key or map ID is required. [Google setup](https://developers.google.com/maps/documentation/javascript/get-api-key)
2. In **APIs & Services → Credentials**, edit the key. Set **Application restrictions** to **Websites**. For a development key, enter `http://localhost:5173/*` and optionally `http://127.0.0.1:5173/*` if you use that address. Match the actual Vite port. Use a separate production browser key restricted to `https://geoquestbg.netlify.app/*` and any other exact deployed host you use. Add preview hosts individually only if they need Google Maps. Under **API restrictions**, choose **Restrict key** and select **Maps JavaScript API**. [Google key restrictions](https://developers.google.com/maps/api-security-best-practices)
3. Add `VITE_GOOGLE_MAPS_API_KEY=your_restricted_browser_key_here` to the ignored `.env.local` beside `package.json`, replace the placeholder with your development key, and restart Vite. Vite embeds this value in the browser bundle, so the website and API restrictions are essential. Keep privileged credentials out of all `VITE_*` variables. [Vite environment variables](https://vite.dev/guide/env-and-mode)
4. On Netlify, set `VITE_GOOGLE_MAPS_API_KEY` in the site's environment variables for the **Production** context and **Builds** scope, then trigger a fresh build of the branch containing the integration. Preserve the existing Mapillary and Supabase variables. [Netlify environment variables](https://docs.netlify.com/build/environment-variables/get-started/)
5. The first map in a game triggers a **Dynamic Maps** load. All rounds and the summary reuse that map. The home page never starts the Google SDK and the app does not cache Google tiles. In **Google Maps Platform → Quotas**, lower the editable map-load quota to the expected burst for your audience. For example, start at around 20 loads per minute for a small pilot if your project's quota settings allow it, and adjust after measuring peak starts. In **Billing → Budgets & alerts**, scope a monthly budget to this project and notify at 50%, 90% and 100%. Budget emails alone do not stop charges. [Maps usage and quotas](https://developers.google.com/maps/documentation/javascript/usage-and-billing) · [Billing budgets](https://docs.cloud.google.com/billing/docs/how-to/budgets)

To verify navigation with a known capture, enter `881801330329324` under **Mapillary image ID** and select **Load ID**. The lab should identify the Sofia capture as spherical. Under **Navigation connections**, choose **Next · 558486230070761** if it appears and confirm that the displayed image ID changes.

Drag the panorama to turn or look up and down. Scroll or use the zoom buttons. Use the connection buttons to navigate and the fullscreen button to expand the viewer. If the browser declines native fullscreen, the viewer fills the browser viewport.

Run `npm run build` for type checking and a production build. Run `npm run coverage` for a fresh terminal sample with the same token. Interactive imagery needs network access and WebGL.

See the [Bulgaria coverage report](docs/MAPILLARY_COVERAGE.md) for results, scope, and data sources.

Gameplay now uses a shared, geographically filtered catalog of 471 metadata-verified
360° starts, with a persistent shuffled queue and recent-location avoidance. See
[location diversity, discovery and validation](docs/LOCATION_DIVERSITY.md) for the
cause of the original repetition, coverage limits and maintenance commands.
