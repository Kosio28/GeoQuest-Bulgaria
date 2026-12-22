import { setupGameRegionPicker } from './region-control.ts';
import { t } from './i18n.ts';
import './play.css';
import './home.css';
import { initializeLanguage } from './i18n.ts';
import { DIFFICULTIES, type Difficulty } from './game.ts';
import { initializeShell, showToast } from './ui.ts';

initializeShell('home');

const form = document.querySelector<HTMLFormElement>('#start')!;
const play = document.querySelector<HTMLButtonElement>('#play')!;
const status = document.querySelector('#start-status')!;
const levels = document.querySelector('#levels')!;
for (const [key, seconds] of Object.entries(DIFFICULTIES)) {
  const label = document.createElement('label');
  const name = key[0].toUpperCase() + key.slice(1);
  const time = seconds === null
    ? '<span data-label="Unlimited time">∞</span>'
    : Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  label.innerHTML = `<input type="radio" name="difficulty" value="${key}" ${seconds === null ? 'checked' : ''}>
    <strong>${time}</strong><span>${name}</span>`;
  levels.append(label);
}
initializeLanguage();
const region = document.querySelector<HTMLButtonElement>('#region')!;
const selectedRegion = setupGameRegionPicker(region, document.querySelector<HTMLInputElement>('#city-search')!, document.querySelector<HTMLElement>('#region-menu')!, document.querySelector<HTMLElement>('#region-options')!);
const updateRegion = () => {
  const city = selectedRegion() !== 'all';
  (levels as HTMLFieldSetElement).disabled = city;
  (levels as HTMLElement).hidden = city;
  document.getElementById('city-time')!.hidden = !city;
};
region.addEventListener('change', updateRegion);
updateRegion();
document.querySelector<HTMLButtonElement>('#how')!.onclick = () => document.querySelector<HTMLDialogElement>('#guide')!.showModal();
let gameModule: Promise<typeof import('./play.ts')> | undefined;
function loadGame() {
  return gameModule ??= import('./play.ts').catch(error => {
    gameModule = undefined;
    throw error;
  });
}
form.onsubmit = async event => {
  event.preventDefault();
  if (play.disabled) return;
  const mode = new FormData(form).get('mode') === 'no-move' ? 'no-move' : 'classic';
  play.disabled = true;
  status.textContent = t('Loading the game…');
  try {
    const { startGame } = await loadGame();
    startGame(mode, new FormData(form).get('difficulty') as Difficulty, selectedRegion());
    status.textContent = '';
  } catch {
    status.textContent = t('The game could not load. Check your connection and try again.');
    showToast(status.textContent);
  } finally {
    play.disabled = false;
  }
};

