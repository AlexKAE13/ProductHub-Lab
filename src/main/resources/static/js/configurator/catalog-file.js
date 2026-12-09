import {profiles} from './dictionary.js';
import {subtypes} from './matrix.js';
import {definitions, identityFields, naturalKey, boundsValid} from './selection.js';

const format = {kind:'lab-device-catalog', version:1, dictionaryVersion:'0.1-draft'};
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const nonempty = value => typeof value === 'string' && value.trim() !== '';
const keysWithin = (obj, allowed) => Object.keys(obj).every(key => allowed.includes(key));
const metadata = ['id','profile','origin','model','vendor','part','revision','source','aliases','subtype','values','version','identity'];

export const catalogFile = models => ({...format, models});

function validValue(field, value) {
    if (object(value) && Object.hasOwn(value,'status'))
        return keysWithin(value,['status']) && ['unknown','na','incomparable','conflict'].includes(value.status);
    switch (field.type) {
        case 'text': case 'enum': return nonempty(value);
        case 'enum_set': return Array.isArray(value) && value.length > 0 && value.every(nonempty);
        case 'number': return Number.isFinite(value);
        case 'boolean': return typeof value === 'boolean';
        case 'range': return object(value) && keysWithin(value,['min','max']) && Number.isFinite(value.min) &&
            Number.isFinite(value.max) && boundsValid(value.min,value.max);
        case 'records': return Array.isArray(value) && value.length > 0 && value.every(row => object(row) &&
            keysWithin(row,field.ports ? ['context','value','pool'] : ['context','value']) &&
            nonempty(row.context) && Number.isFinite(row.value) &&
            (!field.ports || (Number.isSafeInteger(row.value) && row.value >= 0)) &&
            (row.pool === undefined || typeof row.pool === 'string'));
        default: return false;
    }
}

function inspect(raw, index) {
    const errors = [];
    const issue = (path, code, unit) => errors.push({path,code,unit});
    const label = object(raw) ? ['vendor','model','part','revision'].map(key => raw[key]).filter(nonempty).join(' · ') : '';
    const entry = {index, label, errors};
    if (!object(raw)) { issue('', 'cardObject'); return entry; }
    for (const key of Object.keys(raw)) if (!metadata.includes(key)) issue(key,'unexpected');
    const card = {values:{}};
    for (const key of ['vendor','model','part','revision','aliases','source']) {
        const value = raw[key];
        if ((['vendor','model'].includes(key) && !nonempty(value)) || (value !== undefined && typeof value !== 'string')) {
            issue(key,'text');
        } else card[key] = (value ?? '').trim();
    }
    if (card.source) {
        try {
            const url = new URL(card.source);
            if (!/^https?:\/\//i.test(card.source) || !['https:','http:'].includes(url.protocol)) issue('source','url');
        } catch { issue('source','url'); }
    }
    card.profile = raw.profile;
    const validProfile = typeof raw.profile === 'string' && raw.profile !== 'common' && Object.hasOwn(profiles,raw.profile);
    if (!validProfile) issue('profile','profile');
    card.origin = raw.origin;
    if (!['eltex','competitor'].includes(card.origin)) issue('origin','origin');
    if (raw.subtype !== undefined && raw.subtype !== '') {
        if (!validProfile || !subtypes[card.profile]?.includes(raw.subtype)) issue('subtype','subtype');
        else card.subtype = raw.subtype;
    }
    if (raw.id === undefined) card.id = crypto.randomUUID();
    else if (!nonempty(raw.id)) issue('id','text');
    else card.id = raw.id;
    if (raw.values !== undefined && !object(raw.values)) issue('values','cardObject');
    else if (validProfile) {
        for (const [key, value] of Object.entries(raw.values ?? {})) {
            const field = definitions.get(key), path = 'values.' + key;
            if (!field || identityFields.has(key) || !(key.startsWith(card.profile + '.') || key.startsWith('common.'))) {
                issue(path,'field'); continue;
            }
            if (value === null) continue;
            if (!validValue(field,value)) issue(path,'type.' + field.type,field.unit);
            else card.values[key] = value;
        }
    }
    entry.card = card;
    return entry;
}

export function parseCatalog(text) {
    let doc;
    try { doc = JSON.parse(text.replace(/^\uFEFF/,'')); } catch { return {error:'json',entries:[]}; }
    if (!object(doc) || doc.kind !== format.kind) return {error:'kind',entries:[]};
    if (doc.version !== format.version || doc.dictionaryVersion !== format.dictionaryVersion)
        return {error:'version',entries:[]};
    if (!Array.isArray(doc.models)) return {error:'models',entries:[]};
    return {entries:doc.models.map(inspect)};
}

export function planCatalog(entries, existing) {
    const byId = new Map(), identities = new Set();
    function indexCard(card) {
        const key = JSON.stringify(naturalKey(card));
        byId.set(card.id,key); identities.add(key);
    }
    existing.forEach(indexCard);
    return entries.map(entry => {
        if (entry.errors.length) return {...entry,state:'invalid'};
        const {card} = entry;
        const key = JSON.stringify(naturalKey(card));
        if (byId.has(card.id) && byId.get(card.id) !== key)
            return {...entry,state:'invalid',errors:[{path:'id',code:'collision'}]};
        const duplicate = identities.has(key);
        indexCard(card);
        return {...entry,state:duplicate ? 'duplicate' : 'new'};
    });
}
