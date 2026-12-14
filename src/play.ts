import { t, lang } from './i18n.ts';
import { saveCompletedScore } from './account-entry.ts';
import { Game, MAX_GAME_SCORE, MAX_ROUND_SCORE, ROUND_COUNT, DIFFICULTIES, SCORING_VERSION, type Difficulty, type Mode } from './game.ts';
import { RoundClock } from './round-clock.ts';
import { celebratePerfect, stopCelebration } from './celebration.ts';
import { GoogleGuessMap } from './google-guess-map.ts';
import { googleAuthenticationSignal } from './google-maps.ts';
import { resolvedLocation, type LocationSeed } from './locations.ts';
import { loadLocationCatalog } from './catalog-loader.ts';
import { GeographicPicker } from './location-picker.ts';
import { findPanorama, PanoramaError, StreetViewGame, type GooglePanoramaLocation } from './panorama.ts';

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const key = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
const pageLifetime = new AbortController();
const stage = byId('stage');
const panel = byId('map-panel');
const viewerContainer = byId('viewer');
const guessButton = byId<HTMLButtonElement>('guess');
const toggle = byId<HTMLButtonElement>('toggle-map');
const retry = byId<HTMLButtonElement>('retry');
const next = byId<HTMLButtonElement>('next');
const exploreStatus = byId('explore-status');
const loadStatus = byId('load-status');
const progress = byId('progress');
const scoreStatus = byId('score-status');
const retryScore = byId<HTMLButtonElement>('retry-score');
const points = (value: number) => new Intl.NumberFormat(lang()).format(value);
const distance = (meters: number | null) => meters === null ? t('No guess placed') : meters < 1000 ? points(Math.round(meters)) + ' ' + t('m') : new Intl.NumberFormat(lang(), { maximumFractionDigits: 2 }).format(meters / 1000) + ' ' + t('km');
const failureText = (error: unknown) => error instanceof Error ? t(error.message) : t('Google Maps could not load. Check your connection and retry.');
let roundLoadError: unknown;

let game: Game;
let gameId: string;
let viewer: StreetViewGame | undefined;
let map: GoogleGuessMap | undefined;
let historyStorage: Storage | undefined;
try { historyStorage = localStorage; } catch { /* Optional persistence. */ }
const picker = new GeographicPicker(historyStorage);
let locationPool: LocationSeed[] | undefined;
let pendingLocation: { seed: LocationSeed; found: GooglePanoramaLocation } | undefined;
let roundLoadingMessage = 'Finding a Bulgarian Street View panorama…';
let scoreResult: Awaited<ReturnType<typeof saveCompletedScore>> | 'saving' | undefined;
let used: Set<string>;
let busy = false;
let usedPanoramas: Set<string>;
let difficulty: Difficulty = 'relaxed';
const clock = new RoundClock();
let ticking: ReturnType<typeof setInterval> | undefined;
let displayedRemaining: number | null | undefined;
let pointerInside = false;
let expansionOverride: boolean | undefined;
let interacting = false;
let openingTap = false;
const timer = byId('timer');
function stopClock() { clock.stop(); clearInterval(ticking); ticking = undefined; displayedRemaining = undefined; timer.hidden = true; }
function tick() {
  if (!game || game.state !== 'exploring') return;
  if (clock.expired()) { submitGuess(true); return; }
  const remaining = clock.remaining();
  if (remaining === displayedRemaining) return;
  displayedRemaining = remaining;
  timer.hidden = remaining === null;
  timer.textContent = remaining === null ? '' : Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0');
  timer.classList.toggle('warning', remaining !== null && remaining <= 10);
  timer.classList.toggle('urgent', remaining !== null && remaining <= 5);
}
document.addEventListener('visibilitychange', tick);
window.addEventListener('focus', tick);
function setExpanded(expanded: boolean) {
  if (panel.classList.contains('expanded') === expanded && toggle.textContent === (expanded ? t('Shrink map') : t('Expand map'))) return;
  panel.classList.toggle('expanded', expanded);
  toggle.setAttribute('aria-expanded', String(expanded));
  toggle.textContent = expanded ? t('Shrink map') : t('Expand map');
}

function automaticExpansion() {
  const focused = document.activeElement;
  const controlFocused = focused instanceof HTMLElement && focused !== toggle && panel.contains(focused) &&
    Boolean(focused.closest('button,input,select,#map'));
  setExpanded(expansionOverride ?? (pointerInside || interacting || controlFocused));
}
byId('map').addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') { pointerInside = true; automaticExpansion(); } });
panel.addEventListener('pointerleave', event => {
  if (event.pointerType !== 'mouse') return;
  pointerInside = false;
  if (expansionOverride === false) expansionOverride = undefined;
  automaticExpansion();
});
panel.addEventListener('pointerdown', event => {
  openingTap = false;
  if (event.target instanceof Element && event.target.closest('button,a')) return;
  interacting = true;
  if (event.pointerType !== 'mouse' && !panel.classList.contains('expanded') && !stage.classList.contains('revealed')) {
    expansionOverride = true;
    openingTap = true;
    setExpanded(true);
    // First tap opens the map; it must not also place a blind guess.
    event.preventDefault(); event.stopPropagation();
  }
}, true);
panel.addEventListener('click', event => {
  if (!openingTap) return;
  openingTap = false; event.preventDefault(); event.stopImmediatePropagation();
}, true);
window.addEventListener('pointerup', () => { interacting = false; automaticExpansion(); });
window.addEventListener('pointercancel', () => { interacting = false; automaticExpansion(); });
panel.addEventListener('focusin', automaticExpansion);
panel.addEventListener('focusout', () => queueMicrotask(automaticExpansion));
toggle.onclick = () => {
  expansionOverride = !panel.classList.contains('expanded');
  setExpanded(expansionOverride);
};

function updateProgress() {
  progress.textContent = (game.mode === 'classic' ? t('Classic') : t('No Move')) +
    ' · ' + t('Round') + ' ' + game.round + '/' + ROUND_COUNT + ' · ' + points(game.totalPoints) + ' ' + t('pts');
}

function renderMoves() {
  exploreStatus.textContent = game.canMove
    ? t('Drag to look around and use Street View arrows to move.')
    : t('No Move · Drag to look around. Scroll to zoom.');
}

async function chooseLocation(apiKey: string) {
  const pool = locationPool ??= await loadLocationCatalog();
  const excluded = new Set(used);
  // Only unavailable, duplicate, or unsuitable panoramas consume another attempt.
  for (let attempt = 0; attempt < 8; attempt++) {
    const seed = picker.next(pool, excluded);
    if (!seed) break;
    excluded.add(seed.id);
    const found = await findPanorama(seed.point, apiKey, pageLifetime.signal);
    if (found && !usedPanoramas.has(found.pano) && picker.canPlay(resolvedLocation(seed, found.point))) {
      return { seed, found };
    }
  }
  throw new PanoramaError('No more Bulgarian Street View panoramas were found. Try again.');
}

function chooseGuess(point: Parameters<Game['placeGuess']>[0]) {
  if (clock.expired()) { submitGuess(true); return false; }
  if (busy || !game.placeGuess(point)) return false;
  guessButton.disabled = false;
  return true;
}

async function loadRound() {
  if (game.state !== 'loading' || busy) return;
  busy = true;
  stopClock(); stopCelebration();
  updateProgress();
  stage.classList.remove('revealed');
  byId('results').hidden = byId('explore').hidden = panel.hidden = true;
  byId('loading').hidden = false;
  viewerContainer.hidden = retry.hidden = true;
  roundLoadError = undefined;
  roundLoadingMessage = 'Finding a Bulgarian Street View panorama…';
  loadStatus.textContent = t(roundLoadingMessage);
  try {
    if (!key || key === 'your_restricted_browser_key_here') throw new PanoramaError('Google Maps is not configured for this build.');
    const signal = pageLifetime.signal;
    pendingLocation ??= await chooseLocation(key);
    const { seed, found } = pendingLocation;
    viewerContainer.hidden = false;
    viewerContainer.inert = true;
    try {
      viewer ??= await StreetViewGame.create(viewerContainer, key, signal);
      await viewer.show(found.pano, signal);
    } catch {
      pendingLocation = undefined;
      googleAuthenticationSignal.throwIfAborted();
      throw new PanoramaError('Google Street View could not load this panorama. Check your connection and retry.');
    }

    panel.hidden = false;
    toggle.hidden = guessButton.hidden = false;
    guessButton.disabled = true;
    expansionOverride = undefined;
    pointerInside = interacting = false;
    setExpanded(false);
    roundLoadingMessage = 'Loading the guessing map…';
    loadStatus.textContent = t(roundLoadingMessage);
    panel.inert = true;
    try {
      map ??= await GoogleGuessMap.create(byId('map'), chooseGuess, key, signal);
      await map.waitUntilReady(signal);
      map.reset();
    } catch {
      if (!map) byId('map').replaceChildren();
      googleAuthenticationSignal.throwIfAborted();
      throw new PanoramaError('The guessing map could not start. Check your connection and retry.');
    }

    game.openRound(found.point);
    viewer.setNavigation(game.canMove);
    used.add(seed.id);
    usedPanoramas.add(found.pano);
    picker.recordPlayed(resolvedLocation(seed, found.point), seed);
    pendingLocation = undefined;
    clock.start(DIFFICULTIES[difficulty]);
    if (DIFFICULTIES[difficulty] !== null) ticking = setInterval(tick, 100);
    tick();
    byId('loading').hidden = true;
    byId('explore').hidden = false;
    renderMoves();
  } catch (error) {
    viewer?.hide();
    viewerContainer.hidden = panel.hidden = true;
    if (pageLifetime.signal.aborted) return;
    roundLoadError = error;
    loadStatus.textContent = failureText(error);
    retry.hidden = false;
    retry.focus();
  } finally {
    panel.inert = viewerContainer.inert = busy = false;
  }
}

function showResult(focus = true) {
  const summary = game.state === 'summary';
  const result = game.results.at(-1)!;
  stage.classList.add('revealed');
  viewer?.hide();
  viewerContainer.hidden = byId('explore').hidden = true;
  toggle.hidden = guessButton.hidden = true;
  byId('results').hidden = false;
  const scores = byId('round-scores');
  scores.hidden = !summary;
  scores.replaceChildren();
  byId('result-label').textContent = summary ? t('GAME COMPLETE') : t('ROUND') + ' ' + game.round + ' · ' + t('RESULT');
  byId('result-title').textContent = summary ? points(game.totalPoints) + ' / ' + points(MAX_GAME_SCORE) : points(result.points) + ' / ' + points(MAX_ROUND_SCORE);
  const seconds = Math.floor(game.durationMs / 1000);
  byId('result-stats').textContent = summary
    ? t('Average error:') + ' ' + (game.results.some(round => round.guess) ? distance(game.averageMeters) : '—') + ' · ' + t('Total error:') + ' ' + (game.results.some(round => round.guess) ? distance(game.totalMeters) : '—') +
      ' · ' + t('Duration:') + ' ' + Math.floor(seconds / 60) + ' ' + t('min') + ' ' + seconds % 60 + ' ' + t('s')
    : distance(result.meters) + ' · ' + t('Total:') + ' ' + points(game.totalPoints) + ' ' + t('pts');
  if (summary) {
    for (const [index, round] of game.results.entries()) {
      const row = document.createElement('li');
      row.textContent = t('Round') + ' ' + (index + 1) + ': ' + points(round.points) + ' ' + t('pts') + ' · ' + distance(round.meters);
      scores.append(row);
    }
  }
  next.textContent = summary ? t('Play Again') : game.round === ROUND_COUNT ? t('View Game Summary') : t('Next Round');
  map?.reveal(summary ? game.results : [result]);
  updateProgress();
  if (focus) byId('result-title').focus();
}

function submitGuess(expired = false) {
  if ((!expired && busy) || !game.submit(performance.now(), expired || clock.expired())) return;
  stopClock();
  showResult();
  if (game.results.at(-1)?.points === MAX_ROUND_SCORE) celebratePerfect();
  if (game.round === ROUND_COUNT) {
    void showSaveStatus(game, () => saveCompletedScore({
      id: gameId,
      mode: game.mode,
      total_points: game.totalPoints,
      duration_ms: Math.round(game.durationMs),
      completed_at: new Date().toISOString(),
      difficulty,
      time_limit_seconds: DIFFICULTIES[difficulty],
      scoring_version: SCORING_VERSION,
    }));
  }
}
guessButton.onclick = () => submitGuess();
retry.onclick = () => {
  if (!pendingLocation) locationPool = undefined;
  void loadRound();
};

async function showSaveStatus(completed: Game, save: () => ReturnType<typeof saveCompletedScore>) {
  retryScore.hidden = true;
  scoreResult = 'saving';
  renderScoreStatus();
  const result = await save();
  if (game !== completed) return;
  scoreResult = result;
  renderScoreStatus();
  if (result.status === 'pending') {
    retryScore.hidden = false;
    retryScore.onclick = () => void showSaveStatus(completed, result.retry);
  }
}

function renderScoreStatus() {
  const result = scoreResult;
  scoreStatus.hidden = !result || (result !== 'saving' && result.status === 'unavailable');
  if (!result) return;
  if (result === 'saving') {
    scoreStatus.textContent = t('Saving your score…');
    return;
  }
  const messages = {
    saved: result.status === 'saved' && result.personalBest ? t('New personal best!') + ' ' + t('Score saved to your account.') : t('Score saved to your account.'),
    guest: t('Sign in before finishing your next game to save its score.'),
    unavailable: '',
    failed: t('Could not save your score.'),
    pending: t('Score is waiting to sync. Retry when you’re connected.'),
  };
  scoreStatus.textContent = messages[result.status];
}

export function startGame(mode: Mode, selectedDifficulty: Difficulty = 'relaxed') {
  gameId = crypto.randomUUID();
  stopClock(); stopCelebration();
  difficulty = selectedDifficulty in DIFFICULTIES ? selectedDifficulty : 'relaxed';
  game = new Game(mode);
  picker.beginGame();
  locationPool = undefined;
  pendingLocation = undefined;
  scoreResult = undefined;
  used = new Set();
  usedPanoramas = new Set();
  scoreStatus.hidden = retryScore.hidden = true;
  retryScore.onclick = null;
  byId('home').hidden = true;
  stage.hidden = progress.hidden = false;
  void loadRound();
}

next.onclick = () => {
  if (busy) return;
  stopCelebration();
  if (game.state === 'summary') {
    stage.hidden = progress.hidden = true;
    byId('home').hidden = false;
    byId('open-settings').focus();
  } else {
    const phase = game.advance();
    if (phase === 'summary') showResult();
    else if (phase === 'loading') void loadRound();
  }
};

window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  pageLifetime.abort();
  stopClock(); stopCelebration();
  viewer?.destroy();
  map?.destroy();
});

window.addEventListener('languagechange', () => {
  if (!game || stage.hidden) return;
  updateProgress(); setExpanded(panel.classList.contains('expanded'));
  if (game.state === 'loading') loadStatus.textContent = roundLoadError === undefined
    ? t(roundLoadingMessage)
    : failureText(roundLoadError);
  if (game.state === 'exploring') {
    displayedRemaining = undefined; tick();
    if (game.state === 'exploring') renderMoves();
  }
  if (game.state === 'result' || game.state === 'summary') showResult(false);
  renderScoreStatus();
});
