import {matrixRows, selectionIssue} from './matrix.js';
import {norm, searchKey} from './selection.js';
import {$, t, el, button, profileOptions, labelFor, displayValue, message} from './ui.js';

const nameOf = m => [m.vendor,m.model,m.part,m.revision].filter(Boolean).join(' · ');
function safeSource(raw) {
    try {
        const url = new URL(raw);
        return ['http:','https:'].includes(url.protocol) ? url.href : '';
    } catch { return ''; }
}
function localDate() {
    const now = new Date();
    return [now.getFullYear(),now.getMonth()+1,now.getDate()].map(n => String(n).padStart(2,'0')).join('-');
}

export function comparison(getModels, edit) {
    let profile = 'mes', snapshot, exporting = false;
    const sessions = new Map();
    let indexedModels, indexById;
    const sessionKey = 'lab/comparison/' + document.getElementById('cfg').dataset.owner;
    try {
        const saved = JSON.parse(sessionStorage.getItem(sessionKey));
        if (saved && typeof saved.profile === 'string') profile = saved.profile;
        for (const [key,entry] of Object.entries(saved?.sessions ?? {})) {
            if (Array.isArray(entry.ids)) sessions.set(key,{ids:entry.ids.slice(0,5), differences:entry.differences !== false,
                find:entry.find ?? '', maker:entry.maker ?? ''});
        }
    } catch { /* The active tab also works when browser storage is unavailable. */ }
    function remember() {
        try { sessionStorage.setItem(sessionKey,JSON.stringify({profile,sessions:Object.fromEntries(sessions)})); }
        catch { /* Keep the current in-memory selection. */ }
    }
    function state(key = profile) {
        if (!sessions.has(key)) sessions.set(key,{ids:[], differences:true, find:'', maker:''});
        return sessions.get(key);
    }
    function selected(key = profile) {
        const models = getModels();
        if (models !== indexedModels) {
            indexedModels = models;
            indexById = new Map(models.map(model => [model.id,model]));
        }
        const session = state(key);
        const valid = [];
        for (const id of session.ids) {
            const model = indexById.get(id);
            if (model?.profile === key && !selectionIssue(valid,model)) valid.push(model);
        }
        session.ids = valid.map(m => m.id);
        return valid;
    }
    function choices(items) {
        const host = $('choices'), session = state();
        host.replaceChildren();
        const query = searchKey(session.find);
        const matches = getModels().filter(m => m.profile === profile && (!session.maker || norm(m.vendor) === session.maker) &&
            [m.vendor,m.model,m.part,m.aliases,nameOf(m)].some(value => searchKey(value).includes(query)));
        matches.sort((a,b) => nameOf(a).localeCompare(nameOf(b),'ru',{numeric:true}));
        if (!matches.length) host.append(el('p',t('noDevice'),'muted'));
        for (const model of matches) {
            const row = el('div',null,'cfg-choice'), reason = selectionIssue(items,model);
            row.append(el('span',nameOf(model)));
            if (reason === 'missingSubtype') row.append(button(t(reason),() => edit(model,profile)));
            else {
                const add = button(t(reason || 'toCompare'),() => {
                    if (!selectionIssue(selected(),model)) session.ids.push(model.id);
                    draw();
                });
                add.disabled = !!reason;
                row.append(add);
            }
            host.append(row);
        }
    }
    function selection(items) {
        $('selected-title').textContent = t('selectedTitle',items.length);
        const host = $('selected'); host.replaceChildren();
        items.forEach((m,index) => {
            const row = el('div',null,'cfg-choice');
            row.append(el('strong',nameOf(m)));
            const actions = el('div',null,'cfg-actions');
            if (index === 0) actions.append(el('span',t('basis')));
            else actions.append(button(t('makeBasis'),() => {
                state().ids = [m.id,...state().ids.filter(id => id !== m.id)]; draw();
            }));
            actions.append(button(t('remove'),() => {state().ids = state().ids.filter(id => id !== m.id); draw();}));
            row.append(actions); host.append(row);
        });
    }
    function matrix(items) {
        const onlyDiff = state().differences;
        const rows = items.length >= 2 ? matrixRows(profile,items,onlyDiff) : [];
        const models = items.map((item,index) => ({
            name:[index === 0 ? t('basis') : '', nameOf(item)].filter(Boolean).join('\n'),
            source:safeSource(item.source)
        }));
        snapshot = {profile, title:t('profile.' + profile), differences:onlyDiff, date:localDate(), models,
            rows:rows.map(({field,values,review}) => ({
                group:t(field.group), label:labelFor(field), review,
                cells: values.map(v => ({text:displayValue(v),number:typeof v === 'number' ? v : null}))
            }))};
        const host = $('matrix'); host.replaceChildren(); host.hidden = !rows.length;
        $('export').disabled = !rows.length || exporting;
        $('formats').hidden = true; $('export').setAttribute('aria-expanded','false');
        const hint = !items.length ? 'needTwo' : items.length === 1 ? 'needOne' :
            !rows.length ? (onlyDiff && matrixRows(profile,items,false).length ? 'noDiff' : 'noFacts') : '';
        message($('matrix-hint'),hint);
        if (!rows.length) return;
        const table = el('table',null,'cfg-matrix-table'), head = table.createTHead().insertRow();
        head.append(el('th',t('parameter')));
        for (const model of models) {
            const th = el('th',model.name);
            th.scope = 'col';
            if (model.source) {
                const a = el('a',t('source')); a.href = model.source; a.target = '_blank'; a.rel = 'noopener noreferrer';
                th.append(el('br'),a);
            }
            head.append(th);
        }
        let group = '', body;
        for (const row of snapshot.rows) {
            if (group !== row.group) {
                group = row.group; body = table.createTBody();
                const cell = el('th',group); cell.colSpan = items.length + 1; cell.scope = 'rowgroup';
                body.insertRow().append(cell);
            }
            const tr = body.insertRow(), label = el('th',row.label);
            label.scope = 'row';
            if (row.review) label.append(el('small',t('review')));
            tr.append(label);
            row.cells.forEach(cell => tr.append(el('td',cell.text)));
        }
        host.append(table);
    }
    function draw() {
        const session = state(), items = selected();
        $('compare-profile').value = profile;
        const radios = document.querySelectorAll('input[name=cfgCompareSeg]');
        for (const radio of radios) {
            radio.checked = radio.value === profile;
            radio.parentElement.classList.toggle('on',radio.checked);
        }
        radios[0]?.closest('.seg-row')?._place?.();
        const makers = new Map(getModels().filter(m => m.profile === profile).map(m => [norm(m.vendor),m.vendor]));
        if (!makers.has(session.maker)) session.maker = '';
        $('maker').replaceChildren(new Option(t('allVendors'),''));
        for (const [key,label] of makers) $('maker').add(new Option(label,key));
        $('maker').value = session.maker; $('compare-find').value = session.find;
        $('diff').checked = session.differences;
        choices(items); selection(items); matrix(items); remember();
    }
    async function download(format) {
        if (exporting || !snapshot?.rows.length) return;
        const report = {...snapshot,date:localDate()};
        exporting = true; $('export').disabled = true; $('formats').hidden = true;
        $('export').setAttribute('aria-expanded','false'); message($('export-error'),null);
        try {
            const endpoint = document.querySelector('[data-export-url]').dataset.exportUrl + format;
            const header = document.querySelector('meta[name=_csrf_header]').content;
            const response = await fetch(endpoint,{method:'POST',headers:{'Content-Type':'application/json',
                [header]:document.querySelector('meta[name=_csrf]').content},body:JSON.stringify(report)});
            const mime = format === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
            if (!response.ok || !response.headers.get('Content-Type')?.startsWith(mime)) throw Error();
            const link = el('a'), url = URL.createObjectURL(await response.blob());
            link.href = url; link.download = report.profile + '-' + report.date + '.' + format;
            link.click(); setTimeout(() => URL.revokeObjectURL(url),5000);
        } catch {message($('export-error'),'exportError');}
        finally {exporting = false; $('export').disabled = !snapshot?.rows.length;}
    }
    profileOptions($('compare-profile'));
    $('compare-profile').onchange = e => {profile = e.target.value; draw();};
    document.querySelectorAll('input[name=cfgCompareSeg]').forEach(radio => radio.onchange = () => {profile = radio.value; draw();});
    $('compare-find').oninput = e => {state().find = e.target.value; choices(selected()); remember();};
    $('maker').onchange = e => {state().maker = e.target.value; choices(selected()); remember();};
    $('diff').onchange = e => {state().differences = e.target.checked; matrix(selected()); remember();};
    $('compare-new').onclick = () => edit(null,profile);
    $('export').onclick = () => {
        $('formats').hidden = !$('formats').hidden;
        $('export').setAttribute('aria-expanded',String(!$('formats').hidden));
    };
    $('formats').querySelectorAll('[data-format]').forEach(b => b.onclick = () => download(b.dataset.format));
    return {draw, issue:model => selectionIssue(selected(model.profile),model), fromTender(model) {
        profile = model.profile;
        if (!selectionIssue(selected(),model)) state().ids.push(model.id);
        location.hash = 'compare';
    }};
}
