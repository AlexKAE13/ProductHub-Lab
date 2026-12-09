import {catalogFile} from './catalog-file.js';
import {setupImport} from './import.js';
import {openCatalog, listModels, changeModel} from './store.js';
import {searchKey, totals} from './selection.js';
import {comparison} from './compare.js';
import {editor} from './editor.js';
import {tender} from './fit.js';
import {$, t, el, button, profileOptions, message} from './ui.js';

const root = document.getElementById('cfg');
const owner = root.dataset.owner;
let db, models = [], loaded = false;
const updates = typeof BroadcastChannel === 'function' ? new BroadcastChannel('cfg/' + owner) : null;

function downloadBackup(extra) {
    const rows = extra ? [...models.filter(row => row.id !== extra.id), extra] : models;
    const doc = catalogFile(rows);
    const url = URL.createObjectURL(new Blob([JSON.stringify(doc,null,2)],{type:'application/json'}));
    const a = el('a'); a.href = url; a.download = 'Product-HUB-Lab-' + new Date().toISOString().slice(0,10) + '.json';
    a.click(); setTimeout(() => URL.revokeObjectURL(url),2000);
}
function catalog() {
    const query = searchKey($('find').value), profile = $('cat-profile').value;
    const host = $('models'); host.replaceChildren();
    const found = models.filter(m => (!profile || m.profile === profile) &&
        [m.vendor,m.model,m.part,m.aliases].some(value => searchKey(value).includes(query)));
    found.sort((a,b) => a.model.localeCompare(b.model,'ru',{numeric:true}));
    if (!found.length) host.append(el('p',t(models.length ? 'noDevice' : 'catalogEmpty')));
    for (const model of found) {
        const card = el('article',null,'cfg-item');
        card.append(el('strong',[model.vendor,model.model,model.part,model.revision].filter(Boolean).join(' · ')));
        card.append(el('p',[t('profile.' + model.profile),t(model.origin === 'eltex' ? 'eltex' : 'competitor'),
            t('nFields') + ' · ' + Object.keys(model.values).length].join(' / '),'muted'));
        const actions = el('div',null,'cfg-actions');
        actions.append(button(t('edit'), () => edit(model,model.profile)),button(t('delete'),async () => {
            if (!confirm(t('deletePrompt',model.model))) return;
            try { await persist(model,true); } catch (error) { message($('error'),error.message); }
        }));
        card.append(actions); host.append(card);
    }
}
async function persist(item, remove = false) {
    if (!db) throw Error('storageError');
    await changeModel(db,item,remove);
    await catalogChanged();
}
async function catalogChanged() {
    updates?.postMessage('changed');
    await reload();
}
setupImport(() => db,catalogChanged);
const edit = editor(persist,downloadBackup);
const compare = comparison(() => models, edit);
const fit = tender(() => models,edit,compare);
function route() {
    const key = location.hash.slice(1);
    const view = ['catalog','fit','compare'].includes(key) ? key : 'home';
    for (const section of root.querySelectorAll('[data-view-name]')) section.hidden = section.dataset.viewName !== view;
    $('back').hidden = view === 'home';
    if (view === 'catalog' && loaded) catalog();
    if (view === 'compare' && loaded) compare.draw();
    if (view === 'fit') fit.draw();
}
async function reload() {
    try {
        models = await listModels(db);
        loaded = true;
        message($('error'),null);
        for (const [key,value] of Object.entries(totals(models))) root.querySelector('[data-count="' + key + '"]').textContent = value;
        route();
    } catch { message($('error'),'storageError'); }
}
profileOptions($('profile'));
profileOptions($('cat-profile'),true);
root.querySelectorAll('[data-new]').forEach(node => node.onclick = () => edit(null,$('cat-profile').value || fit.profile()));
$('backup').onclick = () => downloadBackup();
$('find').oninput = catalog;
$('cat-profile').onchange = catalog;
window.addEventListener('hashchange',route);
window.addEventListener('pageshow', event => {if (event.persisted && db) reload();});
document.addEventListener('visibilitychange',() => {if (!document.hidden && db) reload();});
if (updates) updates.onmessage = () => {if (db) reload();};
route();
try {db = await openCatalog(owner); await reload();}
catch {message($('error'),'storageError');}
