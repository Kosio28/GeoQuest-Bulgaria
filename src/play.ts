import { CITY_TIME, citySeeds, inCity, regionName, type Region } from './regions.ts';
import { distanceMeters } from './game.ts';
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
let region: Region = 'all';
let cityRounds: { seed: LocationSeed; found: GooglePanoramaLocation }[] = [];
const roundTime = () => region === 'all' ? DIFFICULTIES[difficulty] : CITY_TIME;
async function prepareCityRounds(apiKey: string, city: Exclude<Region, 'all'>) {
  const pool = citySeeds(city);
  const rounds: typeof cityRounds = [];
  while (pool.length && rounds.length < ROUND_COUNT) {
    const [seed] = pool.splice(Math.floor(Math.random() * pool.length), 1);
    const found = await findPanorama(seed.point, apiKey, pageLifetime.signal);
    if (found && inCity(city, found.point) && rounds.every(round =>
      round.found.pano !== found.pano && distanceMeters(round.found.point, found.point) >= 120)) {
      rounds.push({ seed, found });
    }
  }
  if (rounds.length !== ROUND_COUNT) throw new PanoramaError('Not enough Street View coverage in this city for five rounds. Choose another city or retry.');
  return rounds;
}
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
  if (stage.hidden || !game || game.state !== 'exploring') return;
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
  toggle.title = t('Drag or use arrow keys to resize the map');
  toggle.setAttribute('aria-description', toggle.title);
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
// The corner control anchors the map at bottom right. A tap still toggles presets.
let drag: { x: number; y: number; width: number; height: number } | undefined;
let dragged = false;
function resizeMap(width: number, height: number) {
  expansionOverride = true;
  setExpanded(true);
  panel.style.setProperty('--map-width', Math.max(220, Math.min(innerWidth - 32, width)) + 'px');
  panel.style.setProperty('--map-height', Math.max(196, Math.min(innerHeight - 128, height)) + 'px');
}
toggle.onpointerdown = event => {
  if (!event.isPrimary || event.button !== 0) return;
  toggle.setPointerCapture(event.pointerId);
  dragged = false;
  drag = { x: event.clientX, y: event.clientY, width: panel.offsetWidth, height: panel.offsetHeight };
};
toggle.onpointermove = event => {
  if (!drag || !toggle.hasPointerCapture(event.pointerId)) return;
  const dx = drag.x - event.clientX, dy = drag.y - event.clientY;
  if (!dragged && Math.hypot(dx, dy) < 6) return;
  dragged = true;
  panel.classList.add('resizing');
  resizeMap(drag.width + dx, drag.height + dy);
};
toggle.onlostpointercapture = () => {
  drag = undefined;
  panel.classList.remove('resizing');
};
toggle.onkeydown = event => {
  const dx = event.key === 'ArrowLeft' ? 32 : event.key === 'ArrowRight' ? -32 : 0;
  const dy = event.key === 'ArrowUp' ? 32 : event.key === 'ArrowDown' ? -32 : 0;
  if (!dx && !dy) return;
  event.preventDefault();
  resizeMap(panel.offsetWidth + dx, panel.offsetHeight + dy);
};
toggle.onclick = event => {
  if (dragged && event.detail) return;
  panel.style.removeProperty('--map-width');
  panel.style.removeProperty('--map-height');
  expansionOverride = !panel.classList.contains('expanded');
  setExpanded(expansionOverride);
};

function updateProgress() {
  const mode = game.mode === 'classic' ? t('Classic') : t('No Move');
  progress.innerHTML = `<span>${mode} · ${regionName(region, lang())}</span><b>${t('Round')} ${game.round}/${ROUND_COUNT}</b>
    <strong>${points(game.totalPoints)} ${t('pts')}</strong>`;
}

function renderMoves() {
  exploreStatus.textContent = game.canMove
    ? t('Drag to look around and use Street View arrows to move.')
    : t('No Move · Drag to look around. Scroll to zoom.');
}

async function chooseLocation(apiKey: string) {
  if (region !== 'all') {
    if (!cityRounds.length) cityRounds = await prepareCityRounds(apiKey, region);
    return cityRounds[game.round - 1];
  }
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
  viewerContainer.hidden = retry.hidden = byId('back').hidden = true;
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
    if (region === 'all') picker.recordPlayed(resolvedLocation(seed, found.point), seed);
    pendingLocation = undefined;
    clock.start(roundTime());
    if (roundTime() !== null) ticking = setInterval(tick, 100);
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
    retry.hidden = byId('back').hidden = false;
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
  const score = summary ? game.totalPoints : result.points;
  const max = summary ? MAX_GAME_SCORE : MAX_ROUND_SCORE;
  const title = byId('result-title');
  title.innerHTML = `${points(score)} <small>/ ${points(max)}</small>`;
  byId('results').classList.toggle('perfect', score === max);
  const earned = byId('earned');
  earned.style.width = 100 * score / max + '%';
  if (focus && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    earned.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: 540, easing: 'ease-out' });
  }
  const seconds = Math.floor(game.durationMs / 1000);
  byId('result-stats').innerHTML = summary
    ? t('Average error:') + ' ' + (game.results.some(round => round.guess) ? distance(game.averageMeters) : '—') +
      ' · ' + t('Duration:') + ' ' + Math.floor(seconds / 60) + ' ' + t('min') + ' ' + seconds % 60 + ' ' + t('s')
    : `<strong>${distance(result.meters)}</strong> · ${t('Total:')} ${points(game.totalPoints)} ${t('pts')}`;
  if (summary) {
    const best = game.results.filter(round => round.meters !== null)
      .sort((a, b) => b.points - a.points || a.meters! - b.meters!)[0];
    for (const [index, round] of game.results.entries()) {
      const row = document.createElement('li');
      if (round === best) row.className = 'best';
      row.innerHTML = `<span>${t('Round')} ${index + 1}${round === best ? '<small>' + t('Best round') + '</small>' : ''}</span>
        <span>${distance(round.meters)}</span><b>${points(round.points)} ${t('pts')}</b>`;
      scores.append(row);
    }
  }
  next.textContent = summary ? t('Play Again') : game.round === ROUND_COUNT ? t('View Game Summary') : t('Next Round');
  map?.reveal(summary ? game.results : [result]);
  updateProgress();
  if (focus) {
    title.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }
}

function submitGuess(expired = false) {
  if ((!expired && busy) || !game.submit(performance.now(), expired || clock.expired())) return;
  stopClock();
  menu.close();
  showResult();
  if (game.results.at(-1)?.points === MAX_ROUND_SCORE) celebratePerfect();
  if (game.round === ROUND_COUNT) {
    void showSaveStatus(game, () => saveCompletedScore({
      id: gameId,
      mode: game.mode,
      total_points: game.totalPoints,
      duration_ms: Math.round(game.durationMs),
      completed_at: new Date().toISOString(),
      difficulty: region === 'all' ? difficulty : null,
      region,
      time_limit_seconds: roundTime(),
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

export function startGame(mode: Mode, selectedDifficulty: Difficulty = 'relaxed', selectedRegion: Region = 'all') {
  gameId = crypto.randomUUID();
  stopClock(); stopCelebration();
  difficulty = selectedDifficulty in DIFFICULTIES ? selectedDifficulty : 'relaxed';
  region = selectedRegion;
  cityRounds = [];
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

const menu = byId<HTMLDialogElement>('game-menu');
byId('options').onclick = () => {
  byId('game-account').hidden = byId('open-account').hidden;
  byId('menu-warning').hidden = roundTime() === null;
  menu.showModal();
};
byId('game-language').onclick = () => byId('language').click();
byId('game-account').onclick = () => {
  menu.close();
  byId('open-account').click();
};
function returnHome() {
  if (busy) return;
  menu.close();
  stopClock(); stopCelebration();
  viewer?.hide();
  stage.hidden = progress.hidden = true;
  byId('home').hidden = false;
  byId('play').focus();
}
byId('main-menu').onclick = byId('leave').onclick = byId('back').onclick = returnHome;
next.onclick = () => {
  if (busy) return;
  stopCelebration();
  if (game.state === 'summary') {
    startGame(game.mode, difficulty, region);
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
