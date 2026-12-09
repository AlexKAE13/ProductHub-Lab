import {fieldsFor, identityFields, measurement, norm, readValue} from './selection.js';

export const limit = 5;
export const subtypes = {ant_mount:['antenna','mount','accessory'], optics:['transceiver','splitter','passive']};
const roles = {bw:'bw.role', iot_nodes:'iot_nodes.role', automation:'automation.role', power:'power.role', gateway:'gateway.role'};

export function selectionIssue(selected, model) {
    if (selected.some(item => item.id === model.id)) return 'selected';
    if (selected.length >= limit) return 'limit';
    if (subtypes[model.profile] && !subtypes[model.profile].includes(model.subtype)) return 'missingSubtype';
    if (selected.some(item => item.profile !== model.profile ||
            (subtypes[model.profile] && item.subtype !== model.subtype))) return 'incompatible';
    const role = roles[model.profile];
    if (role && selected.some(item => typeof item.values[role] === 'string' &&
        typeof model.values[role] === 'string' && norm(item.values[role]) !== norm(model.values[role]))) return 'incompatible';
    return '';
}

function classify(field, raw) {
    if (raw == null || raw === '' || raw.status === 'unknown' || (Array.isArray(raw) && !raw.length)) return {empty:true};
    if (raw.status) return {canonical:raw.status, review:raw.status !== 'na'};
    if (field.type === 'records') {
        const numbers = new Map();
        const entries = raw.map(record => {
            const m = measurement(record.context,record.value);
            if (!numbers.has(m.context)) numbers.set(m.context,new Set());
            numbers.get(m.context).add(m.value);
            return JSON.stringify([m.context,m.value,norm(record.pool)]);
        }).sort();
        return {canonical:JSON.stringify(entries), contexts: JSON.stringify([...numbers.keys()].sort()),
            review:!field.ports && [...numbers.values()].some(set => set.size > 1)};
    }
    if (field.type === 'enum_set') return {canonical:JSON.stringify([...new Set(raw.map(norm))].sort())};
    if (field.type === 'range') return {canonical:JSON.stringify([raw.min,raw.max])};
    return {canonical:typeof raw === 'string' ? norm(raw) : raw};
}

export function matrixRows(profile, models, differences) {
    const groups = new Map();
    for (const field of fieldsFor(profile)) {
        if (identityFields.has(field.key)) continue;
        const values = models.map(model => readValue(model,field.key));
        const facts = values.map(value => classify(field,value));
        if (facts.every(fact => fact.empty)) continue;
        const contexts = new Set(facts.map(fact => fact.contexts).filter(Boolean));
        const review = facts.some(fact => fact.empty || fact.review) || (!field.ports && contexts.size > 1);
        if (differences && !review && new Set(facts.map(fact => fact.canonical)).size === 1) continue;
        if (!groups.has(field.group)) groups.set(field.group,[]);
        groups.get(field.group).push({field,values,review});
    }
    return [...groups.values()].flat();
}
