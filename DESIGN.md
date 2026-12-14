# GeoQuest Bulgaria design guidelines

## Brand identity

Use `Logo()` from `src/Logo.ts` for every application brand lockup. The shared
shell in `src/ui.ts` renders it on the main menu
and Leaderboard. Do not duplicate the markup or restore the old
letter G icon.

`public/logo.svg` is the original supplied SVG vector and the single source for
both the logo image and browser favicon. Preserve its 64 × 64 viewBox, rounded
green tile, white location pin, and compass arrow. Do not rasterize, crop, stretch,
recolor, add a background, or apply theme filters. Its fixed artwork colors are
green `#41634E` and white `#FFFFFF`; the transparent outer inset is intentional.
All HTML entry points reference this asset as an `image/svg+xml` favicon.

## Wordmark and layout

Preserve the text **GeoQuest Bulgaria** and its existing typography: shared body
font, bold weight, letter spacing `-.035em`, and theme text color, with Bulgaria
in the theme primary color. The icon does not replace the wordmark.

- Render the icon at 44 × 44 CSS pixels, with explicit image dimensions to avoid
  layout shift and no flex shrinking.
- Keep a 12px (`--space-3`) gap between icon and wordmark; vertically center both.
- Keep the wordmark on one line. Use the existing 18px desktop and 16px mobile
  type sizes, with the existing mobile breakpoint at 760px.
- Let navigation wrap using the shared header rules. Preserve header padding,
  content alignment, and the minimum supported viewport width of 320px.
- Retain the home link and visible keyboard focus. The link has the accessible
  name “GeoQuest Bulgaria”; the adjacent icon is decorative to avoid repeating it.

## Themes and scope

Keep the icon's original colors across surfaces and system color preferences.
Wordmark colors continue to use `--color-text` and `--color-primary` so they
inherit the application theme. The default theme is dark. The header theme control persists the light or dark choice locally.

Reuse `src/design.css` tokens and the existing page styles. Branding changes
must not alter page composition, gameplay, authentication, or database behavior.

## Verification

Run `npm run build`. Check the public pages at desktop and mobile
widths for a loaded vector icon, unchanged wordmark, consistent spacing, no
clipping, working home navigation, and the shared SVG favicon. Recheck English
and Bulgarian and system light/dark preferences when updating the lockup.

## Shared design system

The game menu sets the visual direction. Use charcoal and forest surfaces,
green for actions and gold for exceptional results. Use the paired light and
dark tokens in `src/design.css`. The guess marker uses purple to stand apart
from the actual position. Preserve Google attribution, controls and map colors.
The Rhodope illustration is local menu artwork. Never load a provider for it.

### Typography

Use `--font-body`: Inter when available, then Segoe UI and system sans-serif.
Headings, scores and primary actions use locally bundled Exo 2 ExtraBold with Latin and Cyrillic subsets. Normal, medium,
semibold and bold weights are 400, 500, 600 and 700. Use the shared size tokens:
12px captions, 14px secondary copy/controls, 16px body, 18px supporting headings,
24px modal headings. Page headings scale from 32px to 56px; the homepage retains
its larger hero type. Body line height is 1.6, headings 1.15. Use tabular numbers
for scores and clocks. Do not reduce essential body copy to fit a layout.

### Spacing, surfaces, and layout

The spacing scale is 4, 8, 12, 16, 20, 24, 32, 40, 48 and 64px, exposed as
`--space-*`. Use these tokens for repeated padding and gaps. Controls use a 6px radius, cards 8px and dialogs 10px. Keep regular table rows flat with fine separators.

`initializeShell(page)` in `src/ui.ts` supplies the shared `Logo()`, navigation,
active route, account modal, language control, footer, and skip link. Call it
once before `initializeLanguage()` and before binding page controls. Do not
copy header or account markup into a new entry page. `account-markup.ts` owns
one account view; `account.ts` retains all account behavior. Account access is
available on every entry page using the same auth storage key.

Use `.page-container` for new standard pages. Content width is 80rem (1280px),
with responsive gutters of 20–48px; header and footer edges align with this
column. The homepage shares those dimensions. During gameplay and results hide the masthead and footer. Use the full dynamic viewport for Street View. Keep the HUD clear of the provider controls.

The shared narrow-screen breakpoint is 760px. Navigation remains visible and
wraps without hiding features, with the language control beside the wordmark.
At 320px, labels use the caption size. At narrow widths fold mode, difficulty and date into the player cell. Keep dialogs internally scrollable and map controls at least 44px.

### Component contract

| Element | Reuse |
| --- | --- |
| Button | Native `button`, `.button` for links, `.primary` for primary actions |
| Card | `.card`; add a composition class for layout only |
| Input / dropdown | Native labelled `input`, `select`, `textarea`; shared base rules |
| Modal | Native `dialog.modal`, opened with `showModal()` |
| Navigation | `initializeShell()`; use `aria-current="page"` |
| Score | `.score-display`; locale-aware number formatting in its controller |
| Difficulty / eligibility | `.badge` or `.difficulty-badge`; always a text label |
| Loading | `.loading::before` or `.spinner`, with a nearby `role="status"` |
| Notification | Inline `role="status"`; `showToast(message)` for nonblocking failures |
| Tooltip | Native `title` alongside an accessible name; never essential instructions |
| Icons | `icon()` from `ui.ts`, 24px viewBox, 1.7px rounded currentColor strokes |

Keep loading indicators for actual loading only; failed game loads hide the
spinner and expose the existing retry control. Keep form validation beside the
field, and error/retry messages visible until acted upon. Toasts use a polite
live region, a dismissal button, and a seven-second lifetime. Do not use toast
messages as the only record of important errors. Do not add unused parallel
component systems or replace accessible native selects/dialogs with custom widgets.

### Interaction and motion

All actionable controls have a visible 3px forest green keyboard outline with a
3px offset. Hover changes background and border over 150ms. Use the 250ms token
for resizing the guessing map; a modal may fade/translate 6px over 150ms. Preserve
existing perfect-score celebration behavior. Honor `prefers-reduced-motion`
across scrolling, transitions and animation. Avoid looping decorative motion.
Native dialogs trap focus, support Escape and restore focus; the shell also
supports dismissal by clicking outside their bounding box.

### Language and future work

Every visible label and accessible name must support English and Bulgarian.
Use `data-en`/`data-bg` for static paired strings or `t()` for controller text;
mark controller-owned containers `data-dynamic` where appropriate. Preserve
technical IDs, proper names and attribution. Test long Bulgarian labels and
switching languages while dialogs or results are visible.

Before adding or changing a screen, inspect existing classes and controller
contracts, reuse them, and add a token only when it represents a reusable design
decision. A shared component change must work across Play, Leaderboard and Admin,
including account dialogs and gameplay/results states. Keep scoring, timing,
location selection, map integration, Supabase/auth and database contracts outside
presentation-only work.

### Route and state inventory

- `/` and `/index.html`: main menu with inline mode and difficulty controls, guide dialog, loading/retry,
  panorama gameplay, map, round result, final summary and replay.
- `/leaderboard.html`: filters, loading/retry, empty/table/pagination,
  and authenticated personal record.
- `/admin.html`: access-controlled catalog and leaderboard administration.
- All pages: signed-out sign-in/registration, signed-in public username settings,
  email, score history, paging and sign-out in the shared account dialog.

The corner map button toggles expansion and supports dragging and arrow keys. The game menu allows account access, language changes and leaving a game. The timer continues while a dialog is open.

There are no standalone login, registration, profile, settings or error routes.
Their existing states use the shared surfaces; do not invent duplicate pages.

For verification run `npm test` and `npm run build`, then inspect desktop,
laptop, tablet and mobile, both languages, signed-out and signed-in states.
Use isolated backend fixtures for writes and label them as fixtures; never claim
they verify live authentication or saving. Check console health, meaningful page
content, touch/keyboard actions, overflow, long labels, reduced motion, modal
focus, filters, game results and replay. Preserve any concurrently edited source.
