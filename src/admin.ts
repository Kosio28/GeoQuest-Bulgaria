import './admin.css';
import { initializeLeaderboardAdmin } from './admin-leaderboard.ts';
import { initializeShell, showToast } from './ui.ts';
import { initializeLanguage, lang } from './i18n.ts';
import { getSupabaseClient } from './supabase-client.ts';
import { catalogDraft, catalogStatuses, type CatalogRow, type CatalogStatus } from './admin-catalog.ts';

import { regionOf, type Environment } from './location-catalog.ts';

initializeShell('admin');
initializeLanguage();
const el = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const tr = (en: string, bg: string) => lang() === 'bg' ? bg : en;
const format = (n: number) => new Intl.NumberFormat(lang()).format(n);
const client = getSupabaseClient();
const setModerationAccess = client && initializeLeaderboardAdmin(client);
const pageSize = 20;
const mapsKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim();
const catalogTable = 'google_location_catalog';
type Access = 'loading' | 'configuration' | 'signin' | 'denied' | 'error' | 'allowed';
let access: Access = 'loading';
let owner: string | undefined;
let accessRev = 0, listRev = 0, offset = 0;
let edit: CatalogRow | undefined, deletion: CatalogRow | undefined;
let transition: { row: CatalogRow; status: CatalogStatus } | undefined;
let transitionAbort: AbortController | undefined;
let transitionMessage: 'checking' | 'configuration' | 'unavailable' | 'conflict' | 'network' | undefined;
let saveBusy = false, deleteBusy = false;
let rows: CatalogRow[] = [], count = 0, stats: Record<CatalogStatus, number | null> | undefined;
let listState: 'loading' | 'error' | 'ok' = 'ok';
let filter = { prefix: '', status: '' };
type EditError = 'name' | 'coordinates' | 'environment' | 'conflict' | 'duplicate' | 'network';
let editError: EditError | undefined, deleteError: EditError | undefined;

const statuses = () => ({
  draft: tr('Draft', 'Чернова'),
  verified: tr('Verified', 'Проверено'),
  published: tr('Published', 'Публикувано'),
});
const region = (key: string) => ({
  Northwest: 'Северозапад', 'North Central': 'Северен централен район', Northeast: 'Североизток',
  Southwest: 'Югозапад', 'South Central': 'Южен централен район', Southeast: 'Югоизток',
}[key] ?? tr('Unknown region','Неизвестен район'));
function feedback(code?: EditError) {
  return code ? ({
    name: tr('Enter a location name of up to 80 characters.', 'Въведи име на място до 80 знака.'),
    coordinates: tr('Enter coordinates inside Bulgaria with up to five decimal places.', 'Въведи координати в България с до пет знака след десетичния разделител.'),
    environment: tr('Choose an environment.', 'Избери среда.'),
    conflict: tr('The record or your access changed. Close this form and refresh the list.', 'Записът или достъпът са променени. Затвори формата и обнови списъка.'),
    duplicate: tr('A location with these coordinates already exists.', 'Вече има място с тези координати.'),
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
    el<HTMLDialogElement>('admin-transition').close();
    transitionAbort?.abort();
    previewDialog.close();
    stopPreview();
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
    const name = document.createElement('strong'), detail = document.createElement('small');
    name.textContent = row.name;
    const point: [number, number] = [row.longitude, row.latitude];
    const coordinates = point.map(value => new Intl.NumberFormat(lang(), { maximumFractionDigits: 5 }).format(value)).join(' / ');
    const regionName = regionOf(point);
    const title = lang() === 'bg' ? region(regionName) : regionName;
    detail.textContent = [labels[row.status], title, environmentLabel(row.environment), coordinates].join(' · ');
    data.append(name, detail);
    li.append(data, actions);
    const addAction = (label: string, handler: () => void, className = '') => {
      const action = document.createElement('button');
      action.type = 'button';
      action.className = className;
      action.textContent = label;
      action.setAttribute('aria-label', label + ' · ' + row.name);
      action.onclick = handler;
      actions.append(action);
    };
    if (row.status === 'draft') {
      addAction(tr('Edit', 'Редактирай'), () => openEditor(row));
      addAction(tr('Verify', 'Провери'), () => openTransition(row, 'verified'));
      addAction(tr('Delete', 'Изтрий'), () => {
        deletion = row;
        deleteError = undefined;
        renderDialogs();
        el<HTMLDialogElement>('admin-delete').showModal();
      }, 'admin-danger');
    } else {
      if (row.status === 'verified') addAction(tr('Publish', 'Публикувай'), () => openTransition(row, 'published'), 'primary');
      if (row.status === 'published') addAction(tr('Play this location', 'Играй на това място'), () => void openPreview(row));
      addAction(row.status === 'published' ? tr('Unpublish', 'Спри публикуването') : tr('Return to draft', 'Върни в чернова'),
        () => openTransition(row, 'draft'));
    }
    ul.append(li);
  }
}
const environmentLabel = (environment: Environment) => ({
  urban: tr('Urban', 'Градска'),
  rural: tr('Rural', 'Извънградска'),
  unknown: tr('Unknown', 'Неизвестна'),
})[environment];

function renderDialogs() {
  el('admin-editor-title').textContent = edit ? tr('Edit location draft','Редактирай чернова') : tr('Add location draft','Добави чернова за място');
  el('draft-feedback').textContent = feedback(editError);
  el('delete-feedback').textContent = feedback(deleteError);
  if (deletion) el('admin-delete-message').textContent = tr(
    `Permanently delete the draft for ${deletion.name}?`,
    `Да се изтрие ли окончателно черновата за ${deletion.name}?`);
  if (!transition) return;
  const { row, status } = transition;
  const action = status === 'verified' ? tr('Check Street View', 'Провери в Street View') :
    status === 'published' ? tr('Publish', 'Публикувай') :
      row.status === 'published' ? tr('Unpublish', 'Спри публикуването') : tr('Return to draft', 'Върни в чернова');
  el('transition-title').textContent = action + ' · ' + row.name;
  el('transition-confirm').textContent = action;
  el('transition-message').textContent = status === 'verified'
    ? tr('Check for official outdoor Street View coverage within 150 m of these coordinates.', 'Провери за официални кадри на открито от Street View до 150 м от координатите.')
    : status === 'published'
      ? tr('New games can use this location after publication.', 'След публикуване новите игри могат да използват това място.')
      : tr('This location will return to draft and must be checked again before publication.', 'Мястото ще се върне в чернова и трябва да се провери отново преди публикуване.');
  el('transition-feedback').textContent = transitionMessage ? ({
    checking: tr('Checking Street View coverage…', 'Проверка на покритието в Street View…'),
    configuration: tr('Google Maps is not configured in this build.', 'Google Maps не е настроен в тази версия.'),
    unavailable: tr('No suitable Street View coverage was found.', 'Няма подходящо покритие в Street View.'),
    conflict: feedback('conflict'),
    network: tr('Could not complete the action. Check the connection and try again.', 'Действието не завърши. Провери връзката и опитай отново.'),
  })[transitionMessage] : '';
}
function openTransition(row: CatalogRow, status: CatalogStatus) {
  if (transitionAbort) return;
  transition = { row, status };
  transitionMessage = undefined;
  renderDialogs();
  el<HTMLDialogElement>('admin-transition').showModal();
}
async function load(reset = false) {
  if (!client || access !== 'allowed') return;
  if (reset) offset = 0;
  const revision = ++listRev;
  listState = 'loading';
  renderList();
  try {
    let q = client.from(catalogTable).select('id,name,longitude,latitude,environment,status,admin_revision',{ count: 'exact' });
    if (filter.prefix) q = q.ilike('name', filter.prefix.replace(/[\\%_*]/g, '\\$&') + '%');
    if (filter.status) q = q.eq('status', filter.status);
    const [page, ...totals] = await Promise.all([
      q.order('name').order('id').range(offset, offset + pageSize - 1),
      ...catalogStatuses.map(status => client.from(catalogTable).select('id',{ count: 'exact', head: true }).eq('status',status)),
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
  el<HTMLInputElement>('draft-name').value = row?.name ?? '';
  el<HTMLInputElement>('draft-long').value = String(row?.longitude ?? '');
  el<HTMLInputElement>('draft-lat').value = String(row?.latitude ?? '');
  el<HTMLSelectElement>('draft-env').value = row?.environment ?? 'unknown';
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
  const draft = catalogDraft(el<HTMLInputElement>('draft-name').value, el<HTMLInputElement>('draft-long').value,
    el<HTMLInputElement>('draft-lat').value, el<HTMLSelectElement>('draft-env').value);
  if (!draft.row) { editError = draft.error; renderDialogs(); return; }
  const revision = accessRev;
  const dialog = el<HTMLDialogElement>('admin-editor');
  const save = el<HTMLButtonElement>('draft-save');
  saveBusy = true; save.disabled = true; el<HTMLButtonElement>('draft-cancel').disabled = true; editError = undefined; renderDialogs();
  try {
    const base = client.from(catalogTable);
    const req = edit ? base.update(draft.row).eq('id', edit.id).eq('admin_revision', edit.admin_revision) : base.insert(draft.row);
    const { data, error } = await req.select('id');
    if (revision !== accessRev || access !== 'allowed') return;
    if (error) editError = error.code === '23505' ? 'duplicate' : error.code === '42501' ? 'conflict' : 'network';
    else if (!data?.length) editError = 'conflict';
    else { dialog.close(); showToast(() => tr('Draft saved.','Черновата е запазена.')); void load(); }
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
    const { data, error } = await client.from(catalogTable).delete()
      .eq('id', row.id).eq('admin_revision', row.admin_revision).select('id');
    if (revision !== accessRev || access !== 'allowed') return;
    if (error) deleteError = error.code === '42501' ? 'conflict' : 'network';
    else if (!data?.length) deleteError = 'conflict';
    else { dialog.close(); showToast(() => tr('Draft deleted.','Черновата е изтрита.')); void load(); }
  } catch { if (revision === accessRev) deleteError = 'network'; }
  finally { deleteBusy = false; confirm.disabled = false; el<HTMLButtonElement>('delete-cancel').disabled = false; renderDialogs(); }
};
const transitionDialog = el<HTMLDialogElement>('admin-transition');
const transitionConfirm = el<HTMLButtonElement>('transition-confirm');
const transitionCancel = el<HTMLButtonElement>('transition-cancel');
transitionCancel.onclick = () => transitionDialog.close();
transitionDialog.oncancel = event => { if (transitionAbort) event.preventDefault(); };
el<HTMLFormElement>('admin-transition-form').onsubmit = async event => {
  event.preventDefault();
  if (!client || access !== 'allowed' || !transition || transitionAbort) return;
  const { row, status } = transition;
  const revision = accessRev;
  transitionAbort = new AbortController();
  const { signal } = transitionAbort;
  transitionCancel.disabled = transitionConfirm.disabled = true;
  transitionMessage = undefined;
  try {
    if (status === 'verified') {
      if (!mapsKey) { transitionMessage = 'configuration'; return; }
      transitionMessage = 'checking';
      renderDialogs();
      const { findPanorama } = await import('./panorama.ts');
      if (!await findPanorama([row.longitude, row.latitude], mapsKey, signal)) {
        transitionMessage = 'unavailable';
        return;
      }
    }
    signal.throwIfAborted();
    const { data, error } = await client.rpc('admin_transition_google_location', {
      p_id: row.id, p_revision: row.admin_revision, p_status: status,
    }).abortSignal(signal);
    if (revision !== accessRev || access !== 'allowed') return;
    if (error) transitionMessage = error.code === '42501' ? 'conflict' : 'network';
    else if (data !== true) transitionMessage = 'conflict';
    else {
      transitionDialog.close();
      showToast(() => tr('Location status updated.', 'Статусът на мястото е обновен.'));
      void load();
    }
  } catch {
    if (revision === accessRev) transitionMessage = 'network';
  } finally {
    transitionAbort = undefined;
    transitionCancel.disabled = transitionConfirm.disabled = false;
    renderDialogs();
  }
};
const previewDialog = el<HTMLDialogElement>('location-preview');
const previewSurface = el('location-preview-viewer');
const previewLifetime = new AbortController();
let previewRequest: AbortController | undefined;
let previewViewer: Promise<import('./panorama.ts').StreetViewGame> | undefined;
let previewState: 'loading' | 'ready' | 'unavailable' | 'configuration' | 'error' = 'loading';

function renderPreview() {
  el('location-preview-status').textContent = ({
    loading: tr('Looking for Street View coverage…', 'Търсене на покритие в Street View…'),
    ready: '',
    unavailable: tr('No Street View coverage was found within 150 m.', 'Няма покритие в Street View до 150 м.'),
    configuration: tr('Google Maps is not configured.', 'Google Maps не е настроен.'),
    error: tr('Street View could not load. Close and reopen the preview to retry.', 'Street View не се зареди. Затвори и отвори прозореца отново.'),
  })[previewState];
  previewSurface.hidden = previewState !== 'ready';
}

function stopPreview() {
  previewRequest?.abort();
  previewRequest = undefined;
  void previewViewer?.then(viewer => {
    if (!previewDialog.open) viewer.hide();
  }, () => {});
}

async function openPreview(row: CatalogRow) {
  if (access !== 'allowed' || row.status !== 'published' || previewDialog.open) return;
  stopPreview();
  const request = new AbortController();
  previewRequest = request;
  el('location-preview-title').textContent = row.name;
  previewState = mapsKey ? 'loading' : 'configuration';
  renderPreview();
  previewDialog.showModal();
  if (!mapsKey) return;

  try {
    const { findPanorama, StreetViewGame } = await import('./panorama.ts');
    const panorama = await findPanorama([row.longitude, row.latitude], mapsKey, request.signal);
    request.signal.throwIfAborted();
    if (!panorama) {
      previewState = 'unavailable';
    } else {
      previewViewer ??= StreetViewGame.create(previewSurface, mapsKey, previewLifetime.signal)
        .catch(error => { previewViewer = undefined; throw error; });
      const viewer = await previewViewer;
      request.signal.throwIfAborted();
      previewSurface.hidden = false;
      await viewer.show(panorama.pano, request.signal);
      request.signal.throwIfAborted();
      viewer.setNavigation(true);
      previewState = 'ready';
    }
  } catch {
    if (request.signal.aborted) return;
    previewState = 'error';
    void previewViewer?.then(viewer => { if (previewRequest === request) viewer.hide(); }, () => {});
  }
  renderPreview();
}

previewDialog.addEventListener('close', () => { if (!previewDialog.open) stopPreview(); });
window.addEventListener('languagechange', renderPreview);
window.addEventListener('pagehide', event => {
  if (event.persisted) return;
  stopPreview();
  previewLifetime.abort();
  void previewViewer?.then(viewer => viewer.destroy(), () => {});
});

window.addEventListener('languagechange',render);
client?.auth.onAuthStateChange((_event, session) => {
  const id = session?.user.id;
  if (id !== owner) setTimeout(() => void checkAccess(),0); // Keep Supabase calls outside the Auth lock.
});
void checkAccess();
