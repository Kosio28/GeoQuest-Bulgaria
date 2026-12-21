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
