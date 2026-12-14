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
- **Google Maps JavaScript API** за интерактивната карта и Street View панорамите.
- **Supabase** за профилите, съхранението на резултатите и правата за достъп.

## Етап 1

Срокът за етапа е **14 ноември 2026 г.** Локално са подготвени проучване на три сходни игри, план, два означени макета, модел на базата с ER диаграма, 12 описания на задачи и чернова на седмичния отчет. По-долу са указанията за текущата версия на играта.

Планираната структура е `docs/` за документацията и макетите, `database/` за модела на данните, `src/` за играта, `tests/` за тестовете и `presentation/` за материалите за защита.

## Play the prototype

The home page now runs a five-round game. Choose **Classic** to follow connected imagery, or **No Move** to stay on the starting panorama. Both modes let you look around and zoom. Choose Relaxed for an untimed game. Expand the guessing map, click to place or move your pin, and select **GUESS**. Each round is worth up to 5,000 points; the game summary shows your score, distances, and elapsed time.

The game uses Google Street View in **Classic** and **No Move**. Classic enables Street View's native navigation arrows; No Move keeps the starting panorama fixed while allowing the player to look around and zoom. Google Maps powers both the guessing map and the result view. Bulgarian coordinate hints are checked against Street View when selected, and the returned panorama position is checked against the Bulgaria boundary. One Street View panorama and one guessing map are reused through the five rounds and subsequent games in the same page.

Run **npm test** for distance, scoring, and round progression checks.

## Accounts and score history

Open **Account** to create an account or sign in. Submit the fifth guess while signed in to save your score automatically. **My scores** shows your past games, including the mode, points, and duration. If a save fails, retry from the result screen. The same browser also retries pending scores when the account reconnects. Guest games do not create database records.

To enable accounts in a checkout or deployment:

1. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using the project URL and its browser publishable key. Keep privileged keys out of Vite configuration.
2. Apply the migrations in `supabase/migrations/` to that Supabase project if they are not already applied. Signed-in users can read their own history; new scores are saved through a bounded submission RPC. Browser scores remain unverified. See [leaderboard implementation and security limits](docs/LEADERBOARD.md).
3. In Supabase Auth, set the Site URL and allow the exact game URLs for email confirmation redirects, including your local Vite URL for development. Configure [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) before opening signup to players outside your Supabase organization.

## Setup and development tools

The TypeScript prototype uses Vite. Use Node.js 22.12 or later.

1. For local development, create or edit `.env.local` beside `package.json` and set `VITE_GOOGLE_MAPS_API_KEY` to a browser key restricted to your local website referrer and the **Maps JavaScript API**. Restart Vite after changing it. The key is included in browser code, so keep its website and API restrictions enabled. This app uses the Maps JavaScript API for both the interactive map and Street View.
2. Keep [the example configuration](.env.example) free of credentials. Run `git check-ignore -v .env.local` to verify the ignore rule and `git ls-files -- .env.local` to confirm the file is untracked.
3. Run `npm ci` and then `npm run dev`. Open the local URL printed by Vite and select **Play**.

### Google Maps setup

1. Netlify production already has `VITE_GOOGLE_MAPS_API_KEY`; the production website referrer and Maps JavaScript API restrictions and quotas are configured in Google Cloud. Do not add a second key.
2. The Maps JavaScript API bills map loads and dynamic Street View panorama instances separately. GeoQuest shares one map and one panorama instance through the rounds; navigation inside the panorama does not instantiate a new viewer. [Street View rendering](https://developers.google.com/maps/documentation/javascript/streetview) · [usage and billing](https://developers.google.com/maps/faq#how-are-map-loads-counted-on-google-maps-platform)

Run `npm test` and `npm run build` to check the project. Google imagery requires network access and a valid restricted Maps JavaScript API key.

See [Google Street View location selection and limits](docs/GOOGLE_STREET_VIEW.md) for the lookup and reuse details.
