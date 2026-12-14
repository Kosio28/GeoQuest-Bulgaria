import type { SupabaseClient } from '@supabase/supabase-js';
import { lang } from './i18n.ts';
import { showToast } from './ui.ts';

interface Player {
  player_id: string;
  username: string | null;
  score: number;
  hidden: boolean;
}
interface Page {
  rows: Player[];
  matches: number;
  visible: number;
  hidden: number;
}

export function initializeLeaderboardAdmin(client: SupabaseClient) {
  const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
  const tr = (en: string, bg: string) => lang() === 'bg' ? bg : en;
  const format = (n: number) => new Intl.NumberFormat(lang()).format(n);
  const dialog = el<HTMLDialogElement>('moderation-dialog');
  const confirm = el<HTMLButtonElement>('moderation-confirm');
  const cancel = el<HTMLButtonElement>('moderation-cancel');
  const pageSize = 20;
  let active = false;
  let accessRevision = 0;
  let request = 0;
  let offset = 0;
  let filter: { search: string; hidden: boolean | null } = { search: '', hidden: null };
  let page: Page | undefined;
  let state: 'loading' | 'ready' | 'error' = 'loading';
  let selected: Player | undefined;
  let busy = false;
  let saveError = false;

  function name(player: Player) {
    return player.username || tr('Player', 'Играч') + ' ' + player.player_id.slice(-8);
  }

  function renderDialog() {
    if (!selected) return;
    el('moderation-title').textContent = selected.hidden
      ? tr('Restore player to leaderboard?', 'Да се върне ли играчът в класацията?')
      : tr('Hide player from leaderboard?', 'Да се скрие ли играчът от класацията?');
    el('moderation-player').textContent = name(selected);
    el('moderation-error').textContent = saveError
      ? tr('The update could not be confirmed. Refresh the list before trying again.',
        'Промяната не е потвърдена. Обнови списъка, преди да опиташ отново.') : '';
    confirm.disabled = busy || saveError;
    cancel.disabled = busy;
  }

  function render() {
    const rows = el('moderation-rows');
    rows.replaceChildren();
    el('moderation-stats').textContent = page
      ? tr(`Visible: ${format(page.visible)} · Hidden: ${format(page.hidden)}`,
        `Видими: ${format(page.visible)} · Скрити: ${format(page.hidden)}`) : '';
    el('moderation-status').textContent = state === 'loading'
      ? tr('Loading players…', 'Зареждане на играчите…')
      : state === 'error' ? tr('Could not load players. Apply filters to retry.', 'Играчите не се заредиха. Приложи филтрите за нов опит.')
      : page?.matches ? tr(`${format(page.matches)} matching players`, `${format(page.matches)} намерени играчи`)
      : tr('No matching players.', 'Няма съвпадащи играчи.');
    el('moderation-pages').hidden = !page || page.matches <= pageSize;
    el<HTMLButtonElement>('moderation-prev').disabled = offset === 0;
    el<HTMLButtonElement>('moderation-next').disabled = !page || offset + pageSize >= page.matches;
    el('moderation-page').textContent = page ? `${format(offset / pageSize + 1)} / ${format(Math.ceil(page.matches / pageSize))}` : '';
    for (const player of page?.rows ?? []) {
      const row = document.createElement('li');
      const description = document.createElement('div');
      const label = document.createElement('strong');
      const detail = document.createElement('small');
      const button = document.createElement('button');
      label.textContent = name(player);
      detail.textContent = `${format(player.score)} · ${player.hidden ? tr('Hidden','Скрит') : tr('Visible','Видим')}`;
      button.type = 'button';
      button.textContent = player.hidden ? tr('Restore', 'Върни') : tr('Hide', 'Скрий');
      button.setAttribute('aria-label', button.textContent + ' · ' + name(player));
      button.onclick = () => {
        selected = player;
        saveError = false;
        renderDialog();
        dialog.showModal();
      };
      description.append(label, detail);
      row.append(description, button);
      rows.append(row);
    }
    renderDialog();
  }

  async function load() {
    if (!active) return;
    const revision = ++request;
    state = 'loading';
    page = undefined;
    render();
    try {
      const { data, error } = await client.rpc('admin_leaderboard', {
        p_search: filter.search, p_hidden: filter.hidden, p_offset: offset,
      });
      if (revision !== request) return;
      if (error) throw error;
      const result = data as Page;
      if (offset > 0 && offset >= result.matches) {
        offset = Math.floor(Math.max(0, result.matches - 1) / pageSize) * pageSize;
        void load();
        return;
      }
      page = result;
      state = 'ready';
    } catch {
      if (revision !== request) return;
      state = 'error';
    }
    render();
  }

  el<HTMLFormElement>('moderation-filters').onsubmit = event => {
    event.preventDefault();
    const value = el<HTMLSelectElement>('moderation-filter').value;
    filter = { search: el<HTMLInputElement>('moderation-search').value, hidden: value === '' ? null : value === 'hidden' };
    offset = 0;
    void load();
  };
  el<HTMLButtonElement>('moderation-prev').onclick = () => { offset -= pageSize; void load(); };
  el<HTMLButtonElement>('moderation-next').onclick = () => { offset += pageSize; void load(); };
  cancel.onclick = () => { if (!busy) dialog.close(); };
  dialog.oncancel = event => { if (busy) event.preventDefault(); };
  el<HTMLFormElement>('moderation-form').onsubmit = async event => {
    event.preventDefault();
    if (!active || !selected || busy || saveError) return;
    const revision = accessRevision;
    const { player_id, hidden } = selected;
    busy = true;
    renderDialog();
    try {
      const { error } = await client.rpc('admin_set_leaderboard_hidden', {
        p_player: player_id, p_hidden: !hidden,
      });
      if (revision !== accessRevision) return;
      if (error) throw error;
      dialog.close();
      showToast(() => hidden ? tr('Player restored.', 'Играчът е върнат.') : tr('Player hidden.', 'Играчът е скрит.'));
      void load();
    } catch {
      if (revision === accessRevision) saveError = true;
    } finally {
      busy = false;
      renderDialog();
    }
  };
  window.addEventListener('languagechange', render);

  return (allowed: boolean) => {
    active = allowed;
    ++accessRevision;
    ++request;
    if (allowed) { offset = 0; void load(); }
    else { page = undefined; dialog.close(); render(); }
  };
}
