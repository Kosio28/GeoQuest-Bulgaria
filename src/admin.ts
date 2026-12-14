import './admin.css';
import { initializeLeaderboardAdmin } from './admin-leaderboard.ts';
import { initializeShell, showToast } from './ui.ts';
import { initializeLanguage, lang } from './i18n.ts';
import { getSupabaseClient } from './supabase-client.ts';
import { catalogDraft, catalogStatuses, type CatalogRow, type CatalogStatus } from './admin-catalog.ts';

initializeShell('admin');
initializeLanguage();
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const tr = (en: string, bg: string) => lang() === 'bg' ? bg : en;
const format = (n: number) => new Intl.NumberFormat(lang()).format(n);
const client = getSupabaseClient();
const setModerationAccess = client && initializeLeaderboardAdmin(client);
const pageSize = 20;
type Access = 'loading' | 'configuration' | 'signin' | 'denied' | 'error' | 'allowed';
let access: Access = 'loading';
let owner: string | undefined;
let accessRev = 0, listRev = 0, offset = 0;
let edit: CatalogRow | undefined, deletion: CatalogRow | undefined;
let saveBusy = false, deleteBusy = false;
let rows: CatalogRow[] = [], count = 0, stats: Record<CatalogStatus, number | null> | undefined;
let listState: 'loading' | 'error' | 'ok' = 'ok';
let filter = { prefix: '', status: '' };
type EditError = 'id' | 'coordinates' | 'status' | 'conflict' | 'duplicate' | 'network';
let editError: EditError | undefined, deleteError: EditError | undefined;

const statuses = () => ({
  verified: tr('Verified', 'Проверени'),
  pending: tr('Pending', 'Чакат проверка'),
  unavailable: tr('Unavailable', 'Недостъпни'),
});
const region = (key: string) => ({
  Northwest: 'Северозапад', 'North Central': 'Северен централен район', Northeast: 'Североизток',
  Southwest: 'Югозапад', 'South Central': 'Южен централен район', Southeast: 'Югоизток',
}[key] ?? tr('Unknown region','Неизвестен район'));
function feedback(code?: EditError) {
  return code ? ({
    id: tr('Enter a panorama ID with 1 to 24 digits.', 'Въведи ID на панорама от 1 до 24 цифри.'),
    coordinates: tr('Enter decimal coordinates inside Bulgaria.', 'Въведи десетични координати в България.'),
    status: tr('Choose an environment and draft status.', 'Избери среда и статус на черновата.'),
    conflict: tr('The record or your access changed. Close this form and refresh the list.', 'Записът или достъпът са променени. Затвори формата и обнови списъка.'),
    duplicate: tr('A panorama with this ID already exists.', 'Вече има панорама с този ID.'),
    network: tr('The change could not be confirmed. Refresh the list before trying again.', 'Промяната не е потвърдена. Обнови списъка, преди да опиташ отново.'),
  })[code] : '';
}
function setAccess(state: Access) {
  access = state;
  el('admin-gate').hidden = state === 'allowed';
  setModerationAccess?.(state === 'allowed');
  if (state !== 'allowed') {
    ++listRev; rows = []; count = 0; stats = undefined; offset = 0;
    el<HTMLDialogElement>('admin-editor').close();
    el<HTMLDialogElement>('admin-delete').close();
  }
  render();
}
function render() {
  document.title = tr('Admin · GeoQuest Bulgaria','Администратор · GeoQuest Bulgaria');
  el('admin-status').textContent = ({
    loading: tr('Checking your admin access…','Проверка на администраторския достъп…'),
    configuration: tr('This build has no Supabase connection configured.','Тази версия няма настроена връзка със Supabase.'),
    signin: tr('Sign in with an authorized account to open the catalog.','Влез с оторизиран профил, за да отвориш каталога.'),
    denied: tr('This account does not have catalog administration rights.','Този профил няма права за управление на каталога.'),
    error: tr('Could not verify access. Check the connection and that the catalog migration is installed.','Достъпът не може да се потвърди. Провери връзката и дали миграцията за каталога е приложена.'),
    allowed: '',
  })[access];
  el('admin-workspace').hidden = access !== 'allowed';
  el('admin-sign-in').hidden = access !== 'signin';
  el('admin-check').hidden = !['error','denied'].includes(access);
  el('admin-counts').setAttribute('aria-label', tr('Catalog counts','Брой записи в каталога'));
  renderDialogs();
  renderList();
}
function renderList() {
  const statRegion = el('admin-counts');
  statRegion.replaceChildren();
  const labels = statuses();
  for (const status of catalogStatuses) {
    const card = document.createElement('div'); card.className = 'card';
    const label = document.createElement('span'); label.textContent = labels[status];
    const value = document.createElement('strong'); const total = stats?.[status];
    value.textContent = total == null ? '—' : format(total);
    card.append(label,value); statRegion.append(card);
  }
  const ul = el('admin-rows');
  ul.replaceChildren();
  el('admin-list-status').textContent = listState === 'loading' ? tr('Loading locations…','Зареждане на местата…') :
    listState === 'error' ? tr('Locations could not be loaded. Apply filters to retry.','Местата не се заредиха. Приложи филтрите за нов опит.') :
    rows.length ? tr(`${format(count)} matching locations`,`${format(count)} намерени места`) : tr('No matching locations.','Няма съвпадащи места.');
  el('admin-pagination').hidden = count <= pageSize || listState !== 'ok';
  el('admin-page-label').textContent = `${format(Math.floor(offset / pageSize) + 1)} / ${format(Math.max(1, Math.ceil(count / pageSize)))}`;
  el<HTMLButtonElement>('admin-prev').disabled = offset === 0;
  el<HTMLButtonElement>('admin-next').disabled = offset + pageSize >= count;
  if (listState !== 'ok') return;
  for (const row of rows) {
    const li = document.createElement('li'), data = document.createElement('div'), actions = document.createElement('div');
    actions.className = 'account-actions';
    const id = document.createElement('strong'), detail = document.createElement('small');
    id.textContent = row.panorama_id;
    const coordinates = row.metadata.coordinates.map(v => new Intl.NumberFormat(lang(),{ maximumFractionDigits: 5 }).format(v)).join(' / ');
    const title = lang() === 'bg' ? region(row.metadata.region) : row.metadata.region;
    detail.textContent = `${labels[row.verification_status]} · ${title} · ${coordinates}`;
    data.append(id, detail);
    li.append(data);
    if (row.verification_status === 'verified') {
      ul.append(li);
      continue;
    }
    const update = document.createElement('button'); update.type = 'button'; update.textContent = tr('Edit','Редактирай');
    update.setAttribute('aria-label',tr(`Edit panorama ${row.panorama_id}`,`Редактирай панорама ${row.panorama_id}`));
    update.onclick = () => openEditor(row);
    const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'admin-danger';
    remove.textContent = tr('Delete','Изтрий');
    remove.setAttribute('aria-label',tr(`Delete panorama ${row.panorama_id}`,`Изтрий панорама ${row.panorama_id}`));
    remove.onclick = () => { deletion = row; deleteError = undefined; renderDialogs(); el<HTMLDialogElement>('admin-delete').showModal(); };
    actions.append(update, remove); li.append(actions); ul.append(li);
  }
}
function renderDialogs() {
  el('admin-editor-title').textContent = edit ? tr('Edit panorama draft','Редактирай панорама') : tr('Add panorama draft','Добави чернова за панорама');
  el('draft-feedback').textContent = feedback(editError);
  el('delete-feedback').textContent = feedback(deleteError);
  if (deletion) el('admin-delete-message').textContent = tr(
    `Permanently remove panorama ${deletion.panorama_id}? It will be removed from the server catalog.`,
    `Да се изтрие ли окончателно панорама ${deletion.panorama_id}? Тя ще бъде премахната от каталога на сървъра.`);
}
async function load(reset = false) {
  if (!client || access !== 'allowed') return;
  if (reset) offset = 0;
  const revision = ++listRev;
  listState = 'loading';
  renderList();
  try {
    let q = client.from('location_catalog').select('panorama_id,metadata,verification_status,admin_revision',{ count: 'exact' });
    if (filter.prefix) q = q.like('panorama_id', `${filter.prefix}%`);
    if (filter.status) q = q.eq('verification_status', filter.status);
    const [page, ...totals] = await Promise.all([
      q.order('panorama_id').range(offset, offset + pageSize - 1),
      ...catalogStatuses.map(status => client.from('location_catalog').select('panorama_id',{ count: 'exact', head: true }).eq('verification_status',status)),
    ]);
    if (revision !== listRev || access !== 'allowed') return;
    if (page.error) throw page.error;
    count = page.count ?? 0;
    if (offset > 0 && offset >= count) { offset = Math.max(0, Math.floor((count - 1) / pageSize) * pageSize); void load(); return; }
    rows = (page.data ?? []) as CatalogRow[];
    stats = Object.fromEntries(totals.map((v, i) => [catalogStatuses[i],v.error ? null : v.count])) as typeof stats;
    listState = 'ok';
  } catch {
    if (revision !== listRev || access !== 'allowed') return;
    rows = []; count = 0; stats = undefined; listState = 'error';
  }
  renderList();
}
async function checkAccess() {
  if (!client) { setAccess('configuration'); return; }
  const rev = ++accessRev;
  setAccess('loading');
  try {
    const { data: { session }, error: sessionError } = await client.auth.getSession();
    if (rev !== accessRev) return;
    if (sessionError) throw sessionError;
    owner = session?.user.id;
    if (!session) { setAccess('signin'); return; }
    const { data, error } = await client.rpc('can_manage_location_catalog');
    if (rev !== accessRev) return;
    if (error) throw error;
    setAccess(data === true ? 'allowed' : 'denied');
    if (data === true) void load(true);
  } catch { if (rev === accessRev) setAccess('error'); }
}
function openEditor(row?: CatalogRow) {
  edit = row; editError = undefined;
  const id = el<HTMLInputElement>('draft-id');
  id.value = row?.panorama_id ?? ''; id.readOnly = !!row;
  el<HTMLInputElement>('draft-long').value = String(row?.metadata.coordinates[0] ?? '');
  el<HTMLInputElement>('draft-lat').value = String(row?.metadata.coordinates[1] ?? '');
  el<HTMLSelectElement>('draft-env').value = row?.metadata.environment ?? 'unknown';
  el<HTMLSelectElement>('draft-status').value = row?.verification_status === 'unavailable' ? 'unavailable' : 'pending';
  renderDialogs();
  el<HTMLDialogElement>('admin-editor').showModal();
}
el<HTMLFormElement>('admin-filters').onsubmit = event => {
  event.preventDefault();
  filter = { prefix: el<HTMLInputElement>('admin-search').value.trim(), status: el<HTMLSelectElement>('admin-filter-status').value };
  void load(true);
};
el<HTMLButtonElement>('admin-prev').onclick = () => { offset = Math.max(0, offset - pageSize); void load(); };
el<HTMLButtonElement>('admin-next').onclick = () => { offset += pageSize; void load(); };
el<HTMLButtonElement>('admin-new').onclick = () => openEditor();
el<HTMLButtonElement>('admin-sign-in').onclick = () => el<HTMLButtonElement>('open-account').click();
el<HTMLButtonElement>('admin-check').onclick = () => void checkAccess();
el<HTMLButtonElement>('draft-cancel').onclick = () => { if (!saveBusy) el<HTMLDialogElement>('admin-editor').close(); };
el<HTMLButtonElement>('delete-cancel').onclick = () => { if (!deleteBusy) el<HTMLDialogElement>('admin-delete').close(); };
el<HTMLDialogElement>('admin-editor').oncancel = event => { if (saveBusy) event.preventDefault(); };
el<HTMLDialogElement>('admin-delete').oncancel = event => { if (deleteBusy) event.preventDefault(); };
el<HTMLFormElement>('admin-editor-form').onsubmit = async event => {
  event.preventDefault();
  if (!client || access !== 'allowed' || saveBusy) return;
  const draft = catalogDraft(el<HTMLInputElement>('draft-id').value,el<HTMLInputElement>('draft-long').value,
    el<HTMLInputElement>('draft-lat').value, el<HTMLSelectElement>('draft-env').value,el<HTMLSelectElement>('draft-status').value);
  if (!draft.row) { editError = draft.error; renderDialogs(); return; }
  const revision = accessRev;
  const dialog = el<HTMLDialogElement>('admin-editor');
  const save = el<HTMLButtonElement>('draft-save');
  saveBusy = true; save.disabled = true; el<HTMLButtonElement>('draft-cancel').disabled = true; editError = undefined; renderDialogs();
  try {
    const { panorama_id, ...update } = draft.row;
    const base = client.from('location_catalog');
    const req = edit ? base.update(update).eq('panorama_id', edit.panorama_id).eq('admin_revision', edit.admin_revision) : base.insert(draft.row);
    const { data, error } = await req.select('panorama_id');
    if (revision !== accessRev || access !== 'allowed') return;
    if (error) editError = error.code === '23505' ? 'duplicate' : error.code === '42501' ? 'conflict' : 'network';
    else if (!data?.length) editError = 'conflict';
    else { dialog.close(); showToast(tr('Draft saved.','Черновата е запазена.')); void load(); }
  } catch { if (revision === accessRev) editError = 'network'; }
  finally { saveBusy = false; save.disabled = false; el<HTMLButtonElement>('draft-cancel').disabled = false; renderDialogs(); }
};
el<HTMLFormElement>('admin-delete-form').onsubmit = async event => {
  event.preventDefault();
  if (!client || access !== 'allowed' || !deletion || deleteBusy) return;
  const revision = accessRev, row = deletion;
  const dialog = el<HTMLDialogElement>('admin-delete');
  const confirm = el<HTMLButtonElement>('delete-confirm');
  deleteBusy = true; confirm.disabled = true; el<HTMLButtonElement>('delete-cancel').disabled = true; deleteError = undefined; renderDialogs();
  try {
    const { data, error } = await client.from('location_catalog').delete()
      .eq('panorama_id', row.panorama_id).eq('admin_revision',row.admin_revision).select('panorama_id');
    if (revision !== accessRev || access !== 'allowed') return;
    if (error) deleteError = error.code === '42501' ? 'conflict' : 'network';
    else if (!data?.length) deleteError = 'conflict';
    else { dialog.close(); showToast(tr('Panorama deleted.','Панорамата е изтрита.')); void load(); }
  } catch { if (revision === accessRev) deleteError = 'network'; }
  finally { deleteBusy = false; confirm.disabled = false; el<HTMLButtonElement>('delete-cancel').disabled = false; renderDialogs(); }
};
window.addEventListener('languagechange',render);
client?.auth.onAuthStateChange((_event, session) => {
  const id = session?.user.id;
  if (id !== owner) setTimeout(() => void checkAccess(),0); // Keep Supabase calls outside the Auth lock.
});
void checkAccess();
