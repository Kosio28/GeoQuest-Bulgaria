import { cities, regionName, type Region } from './regions.ts';
import { lang, t } from './i18n.ts';

export function setupRegionSelect(select: HTMLSelectElement, search?: HTMLInputElement) {
  const render = () => {
    const current = select.value || 'all';
    const query = search?.value.trim().toLocaleLowerCase() ?? '';
    const options = ['all', ...cities.filter(city => city.slice(1, 3).some(name => String(name).toLocaleLowerCase().includes(query)) || city[0] === current).map(city => city[0])];
    select.replaceChildren(...options.map(id => new Option(regionName(id, lang()), id)));
    select.value = current;
    if (search) search.placeholder = t('Search cities');
  };
  search?.addEventListener('input', render);
  window.addEventListener('languagechange', render);
  render();
  return () => select.value as Region;
}

export function setupGameRegionPicker(trigger: HTMLButtonElement, search: HTMLInputElement, menu: HTMLElement, options: HTMLElement) {
  let selected: Region = 'all';
  const render = () => {
    trigger.querySelector('#region-value')!.textContent = regionName(selected, lang());
    const query = search.value.trim().toLocaleLowerCase();
    const visible = [['all', regionName('all', lang())] as const, ...cities
      .filter(city => city.slice(1, 3).some(name => String(name).toLocaleLowerCase().includes(query)))
      .map(city => [city[0], regionName(city[0], lang())] as const)];
    options.replaceChildren(...visible.map(([id, name]) => {
      const option = document.createElement('button');
      option.type = 'button'; option.role = 'option'; option.className = 'region-option';
      option.textContent = name; option.setAttribute('aria-selected', String(selected === id));
      option.onclick = () => { selected = id as Region; close(); render(); trigger.dispatchEvent(new Event('change')); trigger.focus(); };
      return option;
    }));
  };
  const close = () => { menu.hidden = true; trigger.setAttribute('aria-expanded', 'false'); search.value = ''; render(); };
  const open = () => { menu.hidden = false; trigger.setAttribute('aria-expanded', 'true'); render(); search.focus(); };
  trigger.onclick = () => menu.hidden ? open() : close();
  search.addEventListener('input', render);
  search.addEventListener('keydown', event => { if (event.key === 'Escape') { close(); trigger.focus(); } });
  document.addEventListener('pointerdown', event => { if (!trigger.parentElement!.contains(event.target as Node)) close(); });
  trigger.addEventListener('keydown', event => { if (event.key === 'ArrowDown' || event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } });
  window.addEventListener('languagechange', render);
  render();
  return () => selected;
}
