import {definitions, fieldsFor, norm, numberOf, boundsValid, eligible, evaluate, readValue} from './selection.js';
import {$, t, el, input, button, select, fieldMatches, labelFor, displayValue, hintList} from './ui.js';

const optional = raw => raw == null || String(raw).trim() === '' ? null : numberOf(raw);
function compile(field, data) {
    if (['boolean','enum','enum_set'].includes(field.type)) {
        const choices = [...(data.choices ?? [])];
        if (data.custom?.trim() && !choices.some(choice => norm(choice) === norm(data.custom))) choices.push(data.custom.trim());
        return choices.length ? [{key:field.key, choices, all:data.all}] : [];
    }
    if (field.type === 'text') return data.query?.trim() ? [{key:field.key, query:data.query.trim()}] : [];
    const rules = [];
    for (const raw of field.type === 'records' ? data.rows ?? [] : [data]) {
        const min = optional(raw.min), max = optional(raw.max);
        if (min == null && max == null && !raw.context?.trim()) continue;
        if (!boundsValid(min,max)) throw Error('rangeError');
        if (field.type === 'records') {
            if (!raw.context?.trim() || (min == null && max == null) ||
                (field.ports && [min,max].some(n => n != null && (!Number.isSafeInteger(n) || n < 0))) ||
                rules.some(rule => norm(rule.context) === norm(raw.context))) throw Error('recordError');
        }
        rules.push({key:field.key, min, max, context:raw.context?.trim()});
    }
    return rules;
}
function describe(rule) {
    const field = definitions.get(rule.key);
    const values = rule.choices?.map(choice => typeof choice === 'boolean' ? t(choice ? 'yes' : 'no') : choice)
        .join(rule.all ? ' + ' : ' / ');
    const bounds = [rule.min != null ? t('fromCount') + ' ' + rule.min : '',
        rule.max != null ? t('toCount') + ' ' + rule.max : ''].filter(Boolean).join(' ');
    return [labelFor(field), rule.context, values || rule.query || bounds].filter(Boolean).join(' · ');
}

export function tender(getModels, edit, compare) {
    let profile = 'mes', current, counters = [], errors = new Map(), previewRules = [];
    const sessions = new Map();
    const newSession = () => ({draft: new Map(), applied: [], archive:false, appliedArchive:false, query:'', opened:new Set()});
    const candidates = archive => eligible(getModels(), profile, archive);
    function fieldView(field, data, models) {
        const box = el('div',null,'cfg-field');
        box.dataset.key = field.key;
        box.append(el('strong',labelFor(field)));
        function entry(raw, prop, label, parent) {
            const node = input(label,raw[prop]);
            node.oninput = () => {raw[prop] = node.value; preview();};
            parent.append(node); return node;
        }
        if (['boolean','enum','enum_set'].includes(field.type)) {
            const values = field.type === 'boolean' ? [true,false] : [...(field.options ?? []),
                ...models.flatMap(m => [].concat(readValue(m,field.key) ?? []).filter(v => typeof v === 'string')),
                ...(data.choices ?? [])];
            const unique = new Map(values.map(value => [norm(value), value]));
            if (field.type === 'enum_set') {
                const mode = select([['any',t('selectAny')],['all',t('selectAll')]],t(field.key));
                mode.value = data.all ? 'all' : 'any';
                mode.onchange = () => { data.all = mode.value === 'all'; preview(); };
                box.append(mode);
            }
            const list = el('div'), more = el('details');
            more.append(el('summary',t('more')));
            if (unique.size > 8) {
                const search = input(t('findOption'));
                search.oninput = () => {
                    for (const label of box.querySelectorAll('[data-choice]')) label.hidden = !norm(label.dataset.choice).includes(norm(search.value));
                    more.open = !!search.value.trim();
                };
                box.append(search);
            }
            for (const [index, value] of [...unique.values()].entries()) {
                const word = typeof value === 'boolean' ? t(value ? 'yes' : 'no') : value;
                const line = el('label',null,'cfg-inline'), check = el('input'), count = el('small');
                line.dataset.choice = word;
                check.type = 'checkbox';
                check.checked = (data.choices ?? []).some(existing => norm(existing) === norm(value));
                check.onchange = () => {
                    data.choices = (data.choices ?? []).filter(old => norm(old) !== norm(value));
                    if (check.checked) data.choices.push(value);
                    preview();
                };
                line.append(check, el('span',word), count);
                (index < 6 ? list : more).append(line);
                counters.push({key:field.key, value, count});
            }
            box.append(list);
            if (unique.size > 6) box.append(more);
            if (field.type !== 'boolean') entry(data,'custom',t('custom'),box);
        } else if (field.type === 'text') entry(data,'query',t('value'),box);
        else {
            if (field.type === 'range') box.append(el('small',t('interval')));
            function bounds(raw, parent) {
                const row = el('div',null,'cfg-row');
                entry(raw,'min',t('from'),row);
                entry(raw,'max',t('to'),row);
                parent.append(row);
            }
            if (field.type === 'records') {
                data.rows ??= [{}];
                const rows = el('div');
                function drawRow(raw) {
                    const row = el('div');
                    const context = entry(raw,'context',t('context'),row);
                    const hints = hintList(context, [...new Set([...(field.contexts ?? []),
                        ...models.flatMap(m => Array.isArray(m.values[field.key]) ? m.values[field.key].map(r => r.context) : [])])]);
                    if (hints) row.append(hints);
                    bounds(raw,row);
                    row.append(button(t('remove'), () => {data.rows = data.rows.filter(r => r !== raw); row.remove(); preview();}));
                    rows.append(row);
                }
                data.rows.forEach(drawRow);
                box.append(rows,button(t('row'), () => { const raw = {}; data.rows.push(raw); drawRow(raw); }));
            } else bounds(data,box);
        }
        const error = el('small',null,'cfg-invalid');
        errors.set(field.key,error); box.append(error);
        return box;
    }
    function preview() {
        previewRules = [];
        let valid = true;
        for (const [key,data] of current.draft) {
            const error = errors.get(key);
            try {
                previewRules.push(...compile(definitions.get(key),data));
                if (error) error.textContent = '';
            } catch (e) {
                valid = false;
                if (error) error.textContent = t(e.message);
            }
        }
        const pool = candidates(current.archive);
        const results = pool.map(m => evaluate(m,previewRules));
        $('apply').disabled = !valid;
        $('apply').textContent = t('apply',results.filter(r => r.status === 'pass').length);
        $('preview').textContent = t('preview',results.filter(r => r.status === 'gap').length);
        const byField = new Map();
        for (const {key,value,count} of counters) {
            if (!byField.has(key)) {
                const rest = previewRules.filter(r => r.key !== key);
                byField.set(key,pool.filter(m => evaluate(m,rest).status === 'pass'));
            }
            const rule = {key, choices:[value]};
            count.textContent = '(' + byField.get(key).filter(m => evaluate(m,[rule]).status === 'pass').length + ')';
        }
    }
    function search() {
        current.query = $('filter-search').value;
        for (const group of $('filters').querySelectorAll('details[data-group]')) {
            let shown = 0;
            for (const node of group.querySelectorAll('.cfg-field')) {
                node.hidden = !fieldMatches(definitions.get(node.dataset.key),current.query);
                if (!node.hidden) shown++;
            }
            group.hidden = !shown;
            group.open = !!current.query || current.opened.has(group.dataset.group);
        }
    }
    function draw() {
        current = sessions.get(profile) ?? newSession();
        sessions.set(profile,current);
        $('profile').value = profile;
        for (const radio of document.querySelectorAll('input[name=cfgSeg]')) radio.checked = radio.value === profile;
        const segment = document.querySelector('#cfg .seg-row');
        segment?.querySelectorAll('label').forEach(label => label.classList.toggle('on',label.querySelector('input').checked));
        segment?._place?.();
        counters = []; errors = new Map();
        const all = fieldsFor(profile).filter(f => f.operators.length);
        const models = candidates(true);
        const groups = new Map(), quick = all.filter(f => f.priority === 'quick').slice(0,6);
        for (const field of [...quick,...all.filter(f => !quick.includes(f))]) {
            const key = quick.includes(field) ? 'quick' : field.group;
            if (!groups.has(key)) groups.set(key,[]);
            groups.get(key).push(field);
        }
        const fragment = document.createDocumentFragment(), archive = el('label',null,'cfg-inline'), check = el('input');
        check.type = 'checkbox'; check.checked = current.archive;
        check.onchange = () => {current.archive = check.checked; preview();};
        archive.append(check,el('span',t('archive'))); fragment.append(archive);
        for (const [group,fields] of groups) {
            const section = el('details');
            section.dataset.group = group;
            if (!current.initialized && group === 'quick') current.opened.add(group);
            const summary = el('summary', t(group) + ' (' + fields.length + ')');
            section.append(summary);
            section.ontoggle = () => {
                if (current.query || !section.isConnected) return;
                if (section.open) current.opened.add(group); else current.opened.delete(group);
            };
            for (const field of fields) {
                if (!current.draft.has(field.key)) current.draft.set(field.key,{});
                section.append(fieldView(field,current.draft.get(field.key),models));
            }
            fragment.append(section);
        }
        current.initialized = true;
        $('filters').replaceChildren(fragment);
        $('filter-search').value = current.query; search(); preview(); results();
    }
    function results() {
        const chips = $('chips');
        chips.replaceChildren();
        for (const rule of current.applied) {
            chips.append(button(describe(rule) + ' ×', () => {
                current.applied = current.applied.filter(r => r !== rule);
                const draft = current.draft.get(rule.key);
                if (rule.context && draft?.rows) draft.rows = draft.rows.filter(r => norm(r.context) !== norm(rule.context));
                else current.draft.delete(rule.key);
                draw();
            }));
        }
        if (current.appliedArchive) chips.append(button(t('archive') + ' ×', () => {
            current.archive = false; current.appliedArchive = false; draw();
        }));
        if (!chips.childNodes.length) chips.append(el('p',t('emptyCriteria'),'muted'));
        const list = $('results');
        list.replaceChildren();
        const rows = candidates(current.appliedArchive).map(m => evaluate(m,current.applied));
        if (!rows.length) {list.append(el('p',t('noModels'))); return;}
        for (const state of ['pass','gap','fail']) {
            const items = rows.filter(r => r.status === state);
            if (state !== 'pass' && !items.length) continue;
            const section = el(state === 'fail' ? 'details' : 'section');
            section.append(el(state === 'fail' ? 'summary' : 'h3',t(current.applied.length ? state : 'listTitle') + ' (' + items.length + ')'));
            if (!items.length) section.append(el('p',t('noResults')));
            for (const {model,reasons} of items) {
                const card = el('article',null,'cfg-item');
                card.append(button([model.vendor,model.model,model.revision].filter(Boolean).join(' · '), () => edit(model,profile)));
                const issue = compare.issue(model);
                const add = button(t(issue || 'toCompare'), () => compare.fromTender(model));
                add.disabled = !!issue;
                card.append(add);
                for (const reason of reasons) {
                    const detail = reason.rule ? describe(reason.rule) + ' · ' + displayValue(reason.value,definitions.get(reason.key).unit) : t(reason.key);
                    card.append(el('p',t(reason.status) + ' · ' + detail));
                }
                if (model.source) {
                    const link = el('a',t('source')); link.href = model.source; link.target = '_blank'; link.rel = 'noopener noreferrer'; card.append(link);
                }
                section.append(card);
            }
            list.append(section);
        }
    }
    $('profile').onchange = e => { profile = e.target.value; draw(); };
    document.querySelectorAll('input[name=cfgSeg]').forEach(radio => radio.onchange = () => {profile = radio.value; draw();});
    $('filter-search').oninput = search;
    $('apply').onclick = () => {current.applied = structuredClone(previewRules); current.appliedArchive = current.archive; results();};
    $('reset').onclick = () => {sessions.delete(profile); draw();};
    return {draw, profile: () => profile};
}
