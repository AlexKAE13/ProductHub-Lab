import {norm} from './selection.js';

export const $ = id => document.getElementById('cfg-' + id);
const labels = JSON.parse($('labels').textContent);
export const t = (key, arg) => (labels[key] ?? key).replace('{0}', () => String(arg ?? ''));
export function el(tag, text, cls) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
}
export function input(label, value = '') {
    const node = el('input');
    node.setAttribute('aria-label', label);
    node.placeholder = label;
    node.value = value ?? '';
    return node;
}
export function button(text, click) {
    const node = el('button', text, 'btn');
    node.type = 'button';
    node.addEventListener('click', click);
    return node;
}
export function select(items, label) {
    const node = el('select');
    node.setAttribute('aria-label', label);
    for (const [value, text] of items) node.add(new Option(text, value));
    return node;
}
export function hintList(control, options) {
    if (!options?.length) return;
    const list = el('datalist');
    list.id = 'cfg-list-' + (++nextId);
    for (const value of options) list.append(new Option(value));
    control.setAttribute('list', list.id);
    return list;
}
let nextId = 0;
const groups = {
    groupNetwork: 'mes esr me scs', groupWireless: 'ap wlc bw', groupPon: 'olt ont',
    groupPhone: 'ipphone gateway sbc pbx uc tdm', groupHome: 'home_router repeater stb',
    groupVideo: 'camera acs_access vms', groupIoT: 'iot_hub iot_nodes iot_platform automation',
    groupParts: 'management optics power ant_mount'
};
export function profileOptions(node, all = false) {
    if (all) node.add(new Option(t('allProfiles'), ''));
    for (const [key, ids] of Object.entries(groups)) {
        const group = el('optgroup');
        group.label = t(key);
        for (const id of ids.split(' ')) group.append(new Option(t('profile.' + id), id));
        node.append(group);
    }
}
export function labelFor(field) {
    return t(field.key) + (field.unit ? ' (' + field.unit + ')' : '');
}
export function fieldMatches(field, query) {
    const synonyms = field.ports ? t('portSynonyms') : '';
    return norm([t(field.key), field.key, t(field.group), synonyms, ...(field.options ?? []),
        ...(field.contexts ?? [])].join(' ')).includes(norm(query));
}
export function displayValue(value, unit) {
    if (value == null || value === '') return t('unknown');
    if (value.status) return t(value.status);
    if (typeof value === 'boolean') return t(value ? 'yes' : 'no');
    if (Array.isArray(value)) return value.map(v => typeof v === 'object'
        ? v.context + ' × ' + v.value + (v.pool ? ' (Combo ' + v.pool + ')' : '') : v).join(', ');
    if (typeof value === 'object') return value.min + ' … ' + value.max + (unit ? ' ' + unit : '');
    return String(value) + (unit ? ' ' + unit : '');
}
export function message(node, key) {
    node.textContent = key ? t(key) : '';
    node.hidden = !key;
}
