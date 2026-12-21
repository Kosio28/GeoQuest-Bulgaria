import { setupRegionSelect } from './region-control.ts';
import { initializeShell } from './ui.ts';
import './leaderboard.css';
import { getSupabaseClient } from './supabase-client.ts';
import { initializeLanguage, lang as language } from './i18n.ts';
const text = (en: string, bg: string) => language() === 'bg' ? bg : en;

interface Entry { rank: number; player_id: string; username: string | null; avatar_url: string | null; score: number; mode: string; difficulty: string | null; achieved_at: string; verification: string }
interface Board { rows: Entry[]; podium: Entry[]; total: number; personal: Entry | null; best: number | null; completed_games: number }
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const client = getSupabaseClient();
let offset = 0, request = 0;
let currentUser: string | undefined;
let currentBoard: Board | undefined;
let controller: AbortController | undefined;
const format = (n: number) => new Intl.NumberFormat(language()).format(n);
const modeName = (mode: string) => mode === 'classic' ? text('Classic','Класически') : text('No Move','Без движение');
function node(tag: string, value: string, className = '') {
  const item = document.createElement(tag); item.textContent = value; item.className = className; return item;
}
function name(entry: Entry) { return entry.username ?? text('Unnamed explorer','Изследовател без име'); }
function avatar(entry: Entry) {
  const fallback = node('span', entry.username?.slice(0,2).toUpperCase() ?? 'GQ', 'avatar');
  if (entry.avatar_url?.startsWith('https://')) {
    const img = document.createElement('img'); img.src = entry.avatar_url; img.alt = ''; img.referrerPolicy = 'no-referrer'; img.loading = 'lazy';
    img.onerror = () => img.remove(); fallback.replaceChildren(img);
  }
  return fallback;
}
function render(data: Board) {
  el('rankings').replaceChildren();
  for (const entry of data.rows) {
    const row = document.createElement('tr');
    if (entry.player_id === currentUser) { row.className = 'is-you'; row.setAttribute('aria-label',text('Your result','Твоят резултат')); }
    if (entry.rank <= 3) row.classList.add('place-' + entry.rank);
    const player = node('td','','player-cell'); player.append(avatar(entry),node('span',name(entry)));
    const score = node('td',format(entry.score),'score-cell'); score.append(node('small',entry.verification === 'verified' ? text('Verified','Проверен') : text('Unverified','Непроверен')));
    const difficulties: Record<string,string> = {relaxed:text('Relaxed','Спокойно'),easy:text('Easy','Лесно'),normal:text('Normal','Нормално'),hard:text('Hard','Трудно'),expert:text('Expert','Експерт')};
    row.append(node('td',String(entry.rank),'rank'),player,score,node('td',modeName(entry.mode)),node('td',entry.difficulty ? difficulties[entry.difficulty] ?? entry.difficulty : text('Unspecified','Неуточнена')),node('td',new Intl.DateTimeFormat(language(),{dateStyle:'medium'}).format(new Date(entry.achieved_at))));
    const details = Array.from(row.cells).slice(3).map(cell => cell.textContent).join(' · ');
    player.append(node('small', details, 'mobile-details'));
    el('rankings').append(row);
  }
  el('personal').hidden = !currentUser;
  el('personal').replaceChildren();
  if (currentUser) {
    el('personal').append(node('h2',text('Your stats','Твоите резултати')));
    for (const [label,value] of [[text('Current rank','Текущо място'), data.personal ? '#'+data.personal.rank : '—'],[text('Personal best · all modes','Личен рекорд · всички режими'), data.best === null ? '—' : format(data.best)],[text('Best · selected filters','Най-добър · избрани филтри'),data.personal ? format(data.personal.score) : '—'],[text('Completed games','Завършени игри'),format(data.completed_games)]]) {
      const stat = node('div','','personal-stat'); stat.append(node('small',label),node('strong',value)); el('personal').append(stat);
    }
  }
  el('player-count').textContent = `${format(data.total)} ${data.total === 1 ? text('explorer','изследовател') : text('explorers','изследователи')}`;
  document.querySelector<HTMLElement>('.pagination')!.hidden = data.total <= 20;
  el('page-number').textContent = `${Math.floor(offset/20)+1} / ${Math.max(1,Math.ceil(data.total/20))}`;
  el<HTMLButtonElement>('previous').disabled = offset === 0;
  el<HTMLButtonElement>('more').disabled = offset+20 >= data.total;
  el('board-status').textContent = data.total ? '' : text('No scores for these filters.','Няма резултати за тези филтри.');
}
async function load() {
  const version = ++request;
  controller?.abort();
  controller = new AbortController();
  currentBoard = undefined;
  el('board-status').textContent = text('Loading the leaderboard…','Зареждане на класацията…');
  el('board-retry').hidden = true;
  el('player-count').textContent = '';
  document.querySelector<HTMLElement>('.pagination')!.hidden = true;
  el('rankings').replaceChildren(); el('personal').hidden = true;
  el<HTMLButtonElement>('previous').disabled = el<HTMLButtonElement>('more').disabled = true;
  try {
    if (!client) throw new Error('Configuration unavailable');
    const {data,error} = await client.rpc('get_regional_leaderboard',{
      p_region:el<HTMLSelectElement>('region').value || 'all',
      p_mode:el<HTMLSelectElement>('mode').value || null,
      p_offset:offset,
      p_difficulty:el<HTMLSelectElement>('difficulty').value || null
    }).abortSignal(controller.signal);
    if(version !== request) return;
    if(error) throw error;
    currentBoard = data as Board;
    render(currentBoard);
  } catch {
    if(version !== request) return;
    el('board-status').textContent = text('Could not load the leaderboard. Please try again.','Класацията не може да се зареди. Опитай отново.'); el('board-retry').hidden = false;
  }
}
initializeShell('leaderboard');
initializeLanguage();
const getRegion = setupRegionSelect(el<HTMLSelectElement>('region'));
el('region').onchange = () => {
  const difficulty = el<HTMLSelectElement>('difficulty');
  difficulty.disabled = getRegion() !== 'all';
  if (difficulty.disabled) difficulty.value = '';
  offset = 0;
  void load();
};
el('difficulty').onchange = el('mode').onchange = () => { offset=0; void load(); };
el('more').onclick = () => { offset+=20; void load(); };
el('previous').onclick = () => { offset=Math.max(0,offset-20); void load(); };
el('board-retry').onclick = () => void load();
window.addEventListener('languagechange', () => {
  if (currentBoard) render(currentBoard);
  else if (el('board-retry').hidden) el('board-status').textContent = text('Loading the leaderboard…','Зареждане на класацията…');
  else el('board-status').textContent = text('Could not load the leaderboard. Please try again.','Класацията не може да се зареди. Опитай отново.');
});
window.addEventListener('pageshow', event => { if(event.persisted) void load(); });
async function initialize() {
  if(client) {
    await client.auth.getSession().then(({data})=>{currentUser=data.session?.user.is_anonymous ? undefined : data.session?.user.id;});
    client.auth.onAuthStateChange((_event,session)=>{const next=session?.user.is_anonymous ? undefined : session?.user.id; if(next!==currentUser) {currentUser=next;setTimeout(() => void load(), 0);}});
  }
  void load();
}
void initialize();
