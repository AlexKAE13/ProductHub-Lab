import {subtypes} from './matrix.js';
import {definitions, fieldsFor, identityFields, norm, numberOf, boundsValid} from './selection.js';
import {$, t, el, input, button, select, profileOptions, labelFor, fieldMatches, hintList, message} from './ui.js';

function widget(field, initial) {
    const box = el('section', null, 'cfg-field');
    const body = el('div');
    const status = select(['data', 'unknown', 'na', 'conflict', 'incomparable'].map(s => [s,t(s)]), t('known'));
    status.value = initial?.status ?? 'data';
    const value = initial?.status ? null : initial;
    box.append(el('strong', labelFor(field)), status, body);
    status.onchange = () => { body.hidden = status.value !== 'data'; };
    status.onchange();
    let read;
    if (field.type === 'boolean') {
        const node = select([['',t('unknown')],['true',t('yes')],['false',t('no')]], labelFor(field));
        node.value = value == null ? '' : String(value);
        body.append(node);
        read = () => node.value ? node.value === 'true' : null;
    } else if (field.type === 'range') {
        const min = input(t('from'), value?.min), max = input(t('to'), value?.max);
        body.className = 'cfg-row'; body.append(min, max);
        read = () => {
            if (!min.value.trim() && !max.value.trim()) return null;
            if (!min.value.trim() || !max.value.trim()) throw Error('both');
            const range = {min: numberOf(min.value), max: numberOf(max.value)};
            if (!boundsValid(range.min, range.max)) throw Error('rangeError');
            return range;
        };
    } else if (field.type === 'records') {
        const rows = el('div');
        body.append(el('small', t(field.ports ? 'poolHint' : 'recordHint')), rows);
        const add = (record = {}) => {
            const row = el('div', null, 'cfg-row');
            const context = input(t('context'), record.context), amount = input(t('value'), record.value);
            const hints = hintList(context, field.contexts);
            row.append(context, amount);
            if (hints) row.append(hints);
            if (field.ports) row.append(input(t('pool'), record.pool));
            row.append(button(t('remove'), () => row.remove()));
            rows.append(row);
        };
        (value ?? [{}]).forEach(add);
        body.append(button(t('row'), () => add()));
        read = () => {
            const records = [];
            for (const row of rows.children) {
                const [context, amount, pool] = [...row.querySelectorAll('input')].map(n => n.value.trim());
                if (!context && !amount && !pool) continue;
                const number = numberOf(amount);
                if (!context || !Number.isFinite(number) || (field.ports && (!Number.isSafeInteger(number) || number < 0))) throw Error('recordError');
                records.push({context, value: number, ...(pool ? {pool} : {})});
            }
            return records.length ? records : null;
        };
    } else {
        const node = input(labelFor(field), Array.isArray(value) ? value.join('; ') : value);
        const hints = hintList(node, field.options);
        body.append(node);
        if (hints) body.append(hints);
        if (field.type === 'enum_set') body.append(el('small', t('valuesHint')));
        read = () => {
            const raw = node.value.trim();
            if (!raw) return null;
            if (field.type === 'number') {
                const number = numberOf(raw);
                if (!Number.isFinite(number)) throw Error('rangeError');
                return number;
            }
            if (field.type === 'enum_set') {
                const values = [...new Map(raw.split(';').map(s => s.trim()).filter(Boolean).map(s => [norm(s),s])).values()];
                return values.length ? values : null;
            }
            return raw;
        };
    }
    return {box, read: () => status.value === 'data' ? read() : status.value === 'unknown' ? null : {status:status.value}};
}

export function editor(onSave, onBackup) {
    const dialog = $('editor'), form = $('form'), controls = form.elements;
    const active = new Map();
    const profile = controls.namedItem('profile'), vendor = controls.namedItem('vendor');
    profileOptions(profile);
    let original, otherVendor = '', backup;
    function candidates() {
        const add = $('add-field');
        add.replaceChildren(new Option(t('choose'),''));
        for (const f of fieldsFor(profile.value)) {
            if (!identityFields.has(f.key) && !active.has(f.key) && fieldMatches(f, $('field-search').value))
                add.add(new Option(t(f.group) + ' · ' + labelFor(f), f.key));
        }
        profile.disabled = active.size > 0;
        profile.title = profile.disabled ? t('fieldLock') : '';
    }
    function addField(key, value) {
        const control = widget(definitions.get(key), value);
        active.set(key, control);
        control.box.append(button(t('remove'), () => {active.delete(key); control.box.remove(); candidates();}));
        $('fields').append(control.box);
    }
    function originChange() {
        vendor.readOnly = controls.origin.value === 'eltex';
        vendor.value = vendor.readOnly ? 'Eltex' : otherVendor;
    }
    controls.origin.onchange = originChange;
    vendor.oninput = () => { otherVendor = vendor.value; };
    function subtypeOptions(value = '') {
        const choices = subtypes[profile.value] ?? [];
        $('subtype-label').hidden = !choices.length;
        controls.subtype.replaceChildren(new Option(t('selectSubtype'),''));
        for (const key of choices) controls.subtype.add(new Option(t(key),key));
        controls.subtype.value = value;
    }
    profile.onchange = () => {subtypeOptions(); candidates();};
    $('field-search').oninput = candidates;
    $('add-field').onchange = e => {
        if (e.target.value) {addField(e.target.value, null); candidates();}
    };
    form.querySelectorAll('[data-close]').forEach(node => node.onclick = () => dialog.close());
    form.onsubmit = async event => {
        event.preventDefault();
        message($('form-error'), null);
        const item = {id: original?.id ?? crypto.randomUUID(), version: original?.version, profile: profile.value, values:{}};
        for (const name of ['origin','vendor','model','revision','part','source','aliases']) item[name] = controls.namedItem(name).value.trim();
        if (subtypes[item.profile]) item.subtype = controls.subtype.value;
        const submit = form.querySelector('[type=submit]');
        try {
            if (!item.vendor || !item.model) throw Error('identityError');
            if (item.source && !/^https?:\/\//i.test(item.source)) throw Error('sourceError');
            for (const [key, control] of active) {
                try {
                    const value = control.read();
                    if (value != null) item.values[key] = value;
                } catch (error) {
                    control.box.scrollIntoView({block:'center'});
                    throw error;
                }
            }
            submit.disabled = true;
            await onSave(item);
            dialog.close();
        } catch (error) {
            message($('form-error'), error.message);
            $('form-error').scrollIntoView({block:'nearest'});
            if (error.message === 'storageError') {
                backup?.remove();
                backup = button(t('backup'), () => onBackup(item));
                $('form-error').after(backup);
            }
        } finally { submit.disabled = false; }
    };
    return (model, selectedProfile) => {
        original = model;
        backup?.remove(); form.reset(); $('fields').replaceChildren(); active.clear();
        $('editor-title').textContent = t(model ? 'edit' : 'add');
        message($('form-error'), null);
        for (const key of ['part','model','revision','source','aliases']) controls.namedItem(key).value = model?.[key] ?? '';
        otherVendor = model?.origin === 'competitor' ? model.vendor : '';
        controls.origin.value = model?.origin ?? 'eltex'; originChange();
        profile.value = model?.profile ?? selectedProfile;
        subtypeOptions(model?.subtype);
        for (const [key, value] of Object.entries(model?.values ?? {})) addField(key,value);
        candidates();
        dialog.showModal();
        controls.namedItem('model').focus();
    };
}
