import '@fontsource/exo-2/latin-800.css';
import '@fontsource/exo-2/cyrillic-800.css';
import './design.css';
import { Logo } from './Logo.ts';
import { initializeAccount } from './account-entry.ts';
import { accountMarkup } from './account-markup.ts';
import { t, translatePage } from './i18n.ts';

type Page = 'home' | 'leaderboard' | 'admin';
const paths = {
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  menu: '<path d="M3 6h18M3 12h18M3 18h18"/>',
  route: '<circle cx="5" cy="18" r="3"/><circle cx="19" cy="6" r="3"/><path d="M8 18h10a3 3 0 0 0 0-6H6a3 3 0 0 1 0-6h10"/>',
  play: '<path fill="currentColor" d="M6 4v16l13-8Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1"/>',
  moon: '<path d="M20 15A9 9 0 0 1 9 4a9 9 0 1 0 11 11Z"/>',
  compass: '<circle cx="12" cy="12" r="9"/><path d="m16 8-2.5 5.5L8 16l2.5-5.5Z"/>',
  pin: '<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="2.5"/>',
  trophy: '<path d="M8 3h8v6a4 4 0 0 1-8 0Zm0 2H4v2a4 4 0 0 0 4 4m8-6h4v2a4 4 0 0 1-4 4m-4 2v6m-4 2h8"/>',
};
export function icon(name: keyof typeof paths) {
  return `<svg class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]}</svg>`;
}

const sitePolicyMarkup = `
  <dialog id="terms-and-privacy" class="modal" aria-labelledby="site-policy-title">
    <div class="account-heading">
      <h2 id="site-policy-title" data-en="Terms and privacy" data-bg="Условия и поверителност">Terms and privacy</h2>
      <form method="dialog"><button data-en="Close" data-bg="Затвори">Close</button></form>
    </div>
    <h3 data-en="Terms of use" data-bg="Условия за ползване">Terms of use</h3>
    <p data-en="GeoQuest Bulgaria is an educational geography game. Maps and Street View in the game are provided by Google Maps. Your use of these features is subject to Google's terms." data-bg="GeoQuest Bulgaria е образователна игра по география. Картите и Street View в играта се предоставят от Google Maps. За ползването им важат условията на Google.">GeoQuest Bulgaria is an educational geography game. Maps and Street View in the game are provided by Google Maps. Your use of these features is subject to Google's terms.</p>
    <p><a href="https://maps.google.com/help/terms_maps.html" data-en="Google Maps and Google Earth Additional Terms of Service" data-bg="Допълнителни условия за Google Maps и Google Earth">Google Maps and Google Earth Additional Terms of Service</a></p>
    <h3 data-en="Privacy" data-bg="Поверителност">Privacy</h3>
    <p data-en="The game uses Supabase to manage email sign-in, optional public usernames, and saved scores. Eligible leaderboard entries display a public name and result. Your email and personal game history are available in your account." data-bg="Играта използва Supabase за вход с имейл, незадължителни публични имена и запазени резултати. Класацията показва публичното име и резултата на участниците. Имейлът и личната история на игрите ти са достъпни в профила ти.">The game uses Supabase to manage email sign-in, optional public usernames, and saved scores. Eligible leaderboard entries display a public name and result. Your email and personal game history are available in your account.</p>
    <p data-en="Your browser stores preferences, sign-in state, and recent starting locations. When you use maps or Street View, your browser sends requests to Google. Google's privacy policy describes how it handles data from those requests." data-bg="Браузърът ти пази настройките, сесията и наскоро използваните начални места. Когато използваш картите или Street View, браузърът изпраща заявки до Google. Декларацията за поверителност на Google описва как се обработват данните от тези заявки.">Your browser stores preferences, sign-in state, and recent starting locations. When you use maps or Street View, your browser sends requests to Google. Google's privacy policy describes how it handles data from those requests.</p>
    <p><a href="https://policies.google.com/privacy" data-en="Google Privacy Policy" data-bg="Декларация за поверителност на Google">Google Privacy Policy</a></p>
  </dialog>`;

/** Shared semantic shell. Screen controllers retain their existing IDs. */
export function initializeShell(page: Page) {
  document.body.dataset.page = page;
  const header = document.querySelector<HTMLElement>('.masthead') ?? document.createElement('header');
  header.className = 'masthead';
  if (!header.isConnected) document.body.prepend(header);
  header.innerHTML = `${Logo()}
    <nav class="header-actions" aria-label="GeoQuest">
      <a href="./" ${page === 'home' ? 'aria-current="page"' : ''} data-en="Play" data-bg="Играй">Play</a>
      <a href="./leaderboard.html" ${page === 'leaderboard' ? 'aria-current="page"' : ''} data-en="Leaderboard" data-bg="Класация">Leaderboard</a>
      ${page === 'admin' ? '<a href="./admin.html" aria-current="page" data-en="Admin" data-bg="Администратор">Admin</a>' : ''}
      <button id="theme" type="button"></button>
      <button data-dynamic id="open-account" type="button" hidden>Account</button>
      <button id="language" type="button" aria-label="Language / Език">EN</button>
    </nav>`;
  const theme = document.querySelector<HTMLButtonElement>('#theme')!;
  function setTheme(light: boolean) {
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    theme.innerHTML = icon(light ? 'moon' : 'sun');
    theme.dataset.label = light ? 'Dark theme' : 'Light theme';
    theme.title = t(theme.dataset.label);
    theme.setAttribute('aria-label', theme.title);
  }
  let light = false;
  try { light = localStorage.getItem('geoquest-theme') === 'light'; } catch { /* Optional. */ }
  setTheme(light);
  theme.onclick = () => {
    light = !light;
    setTheme(light);
    try { localStorage.setItem('geoquest-theme', light ? 'light' : 'dark'); } catch { /* Optional. */ }
  };
  window.addEventListener('languagechange', () => setTheme(light));
  const main = document.querySelector('main')!;
  if (!main.id) main.id = 'main-content';
  const skip = document.createElement('a'); skip.href = '#' + main.id; skip.className = 'skip-link';
  skip.dataset.en = 'Skip to content'; skip.dataset.bg = 'Към съдържанието'; skip.textContent = 'Skip to content';
  skip.addEventListener('click', event => {
    event.preventDefault();
    const target = main.querySelector<HTMLElement>('.home:not([hidden]),.stage:not([hidden])') ?? main;
    target.tabIndex = -1; target.focus(); target.scrollIntoView();
  });
  document.body.prepend(skip);
  const footer = document.createElement('footer'); footer.className = 'site-footer';
  footer.innerHTML = '<span>© 2026 GeoQuest Bulgaria</span><button id="open-site-policy" type="button" data-en="Terms and privacy" data-bg="Условия и поверителност">Terms and privacy</button>';
  document.body.append(footer);
  document.body.insertAdjacentHTML('beforeend', sitePolicyMarkup);
  const sitePolicy = document.querySelector<HTMLDialogElement>('#terms-and-privacy')!;
  const openPolicy = () => { if (!sitePolicy.open) sitePolicy.showModal(); };
  footer.querySelector('button')!.onclick = openPolicy;
  const openLinkedPolicy = () => { if (location.hash === '#terms-and-privacy') openPolicy(); };
  window.addEventListener('hashchange', openLinkedPolicy);
  openLinkedPolicy();
  document.body.insertAdjacentHTML('beforeend', accountMarkup);
  if (!document.getElementById('personal-best')) {
    const context = document.createElement('div'); context.hidden = true;
    context.innerHTML = '<p id="personal-best" data-dynamic hidden></p>'; document.body.append(context);
  }
  for (const element of document.querySelectorAll<HTMLElement>('[data-icon]')) {
    element.innerHTML = icon(element.dataset.icon as keyof typeof paths);
  }
  for (const dialog of document.querySelectorAll('dialog')) {
    dialog.classList.add('modal');
    dialog.addEventListener('click', event => {
      const rect = dialog.getBoundingClientRect();
      if (event.target !== dialog) return;
      const outside = event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom;
      if (outside && dialog.dispatchEvent(new Event('cancel', { cancelable: true }))) dialog.close();
    });
  }
  // Measure wrapped mobile navigation instead of assuming a fixed header height.
  new ResizeObserver(([entry]) => {
    document.documentElement.style.setProperty('--header-height', `${entry.target.getBoundingClientRect().height}px`);
  }).observe(header);
  initializeAccount();
}

/** Nonblocking notifications; form validation stays next to its field. */
export function showToast(message: string | (() => string)) {
  let region = document.getElementById('toast-region');
  if (!region) {
    region = document.createElement('div'); region.id = 'toast-region'; region.className = 'toast-region';
    region.setAttribute('aria-live', 'polite'); document.body.append(region);
  }
  const toast = document.createElement('div'); toast.className = 'toast card';
  const copy = document.createElement('span');
  const close = document.createElement('button'); close.type = 'button';
  const localization = new AbortController();
  const localize = () => {
    copy.textContent = typeof message === 'string' ? message : message();
    close.textContent = t('Close');
  };
  const dismiss = () => {
    localization.abort();
    toast.remove();
  };
  localize();
  window.addEventListener('languagechange', localize, { signal: localization.signal });
  close.onclick = dismiss;
  toast.append(copy, close);
  region.append(toast);
  setTimeout(dismiss, 7000);
}

