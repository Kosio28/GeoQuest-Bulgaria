import { distanceMeters } from './game.ts';
import { inBulgaria, type Coordinates } from './boundary.ts';
import type { LocationSeed } from './locations.ts';

// Conservative central urban play areas (not municipal boundaries).
export const cities = [
  ['sofia','Sofia','София',23.3219,42.6977],
  ['plovdiv','Plovdiv','Пловдив',24.7453,42.1439],
  ['varna','Varna','Варна',27.9147,43.2141],
  ['burgas','Burgas','Бургас',27.4700,42.5048],
  ['ruse','Ruse','Русе',25.9537,43.8487],
  ['stara-zagora','Stara Zagora','Стара Загора',25.6345,42.4258],
  ['pleven','Pleven','Плевен',24.6167,43.4078],
  ['sliven','Sliven','Сливен',26.3229,42.6858],
  ['dobrich','Dobrich','Добрич',27.8273,43.5726],
  ['shumen','Shumen','Шумен',26.9229,43.2712],
  ['pernik','Pernik','Перник',23.0329,42.6052],
  ['haskovo','Haskovo','Хасково',25.5555,41.9344],
  ['yambol','Yambol','Ямбол',26.5035,42.4841],
  ['pazardzhik','Pazardzhik','Пазарджик',24.3336,42.1928],
  ['blagoevgrad','Blagoevgrad','Благоевград',23.0943,42.0209],
  ['veliko-tarnovo','Veliko Tarnovo','Велико Търново',25.6290,43.0825],
  ['vratsa','Vratsa','Враца',23.5483,43.2046],
  ['gabrovo','Gabrovo','Габрово',25.3347,42.8742],
  ['vidin','Vidin','Видин',22.8725,43.9850],
  ['kardzhali','Kardzhali','Кърджали',25.3725,41.6430],
  ['kyustendil','Kyustendil','Кюстендил',22.6872,42.2839],
  ['montana','Montana','Монтана',23.2257,43.4085],
  ['targovishte','Targovishte','Търговище',26.5724,43.2480],
  ['lovech','Lovech','Ловеч',24.7142,43.1351],
  ['silistra','Silistra','Силистра',27.2602,44.1167],
  ['razgrad','Razgrad','Разград',26.5260,43.5272],
  ['smolyan','Smolyan','Смолян',24.7111,41.5751],
] as const;
export type CityId = typeof cities[number][0];
export type Region = 'all' | CityId;
export const CITY_TIME = 90;
export const cityById = (id: string) => cities.find(city => city[0] === id);
export function regionName(id: string, language: 'en' | 'bg') {
  const city = cityById(id);
  return city ? city[language === 'bg' ? 2 : 1] : language === 'bg' ? 'Цяла България' : 'All Bulgaria';
}
export function inCity(id: CityId, point: Coordinates) {
  const city = cityById(id)!;
  return inBulgaria(point) && distanceMeters([city[3], city[4]], point) <= 650;
}
export function citySeeds(id: CityId): LocationSeed[] {
  const city = cityById(id)!;
  const seeds: LocationSeed[] = [];
  for (let x = -2; x <= 2; x++) {
    for (let y = -2; y <= 2; y++) {
      const point: Coordinates = [city[3] + x * 180 / (111320 * Math.cos(city[4] * Math.PI / 180)), city[4] + y * 180 / 111320];
      if (inCity(id, point)) seeds.push({ id: point.join(','), point, region: id, environment: 'urban' });
    }
  }
  return seeds;
}
