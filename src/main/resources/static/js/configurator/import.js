import {parseCatalog, planCatalog} from './catalog-file.js';
import {listModels, commitCatalog} from './store.js';
import {$, t, el, message} from './ui.js';

export function setupImport(getDatabase, onChange) {
    const dialog = $('import-dialog'), file = $('import-file'), submit = $('import-apply');
    const summary = $('import-summary'), details = $('import-details'), error = $('import-error');
    let entries = [], preview = [], generation = 0, writing = false;

    function clear() {
        entries = []; preview = [];
        submit.disabled = true;
        summary.textContent = ''; details.replaceChildren(); message(error,null);
    }
    function render(plan) {
        preview = plan;
        const counts = {new:0, duplicate:0, invalid:0};
        const fragment = document.createDocumentFragment();
        for (const row of plan) {
            counts[row.state]++;
            const li = el('li');
            const title = row.label || t('imp.card',row.index+1);
            li.append(el('strong',title), document.createTextNode(' · ' + t('imp.' + row.state)));
            for (const problem of row.errors) {
                const description = t('imp.' + problem.code) + (problem.unit ? ' (' + problem.unit + ')' : '');
                li.append(el('div',[problem.path,description].filter(Boolean).join(' · '),'cfg-invalid'));
            }
            fragment.append(li);
        }
        details.replaceChildren(fragment);
        summary.textContent = Object.entries(counts).map(([state,count]) => t('imp.count.' + state,count)).join(' · ');
        submit.disabled = counts.new === 0 || counts.invalid > 0;
    }
    $('import-open').onclick = () => {
        clear(); file.value = ''; $('import-result').textContent = ''; dialog.showModal();
    };
    $('import-close').onclick = () => dialog.close();
    dialog.oncancel = event => {if (writing) event.preventDefault();};
    dialog.onclose = () => {generation++; clear();};
    file.onchange = async () => {
        const ticket = ++generation, selected = file.files[0];
        clear();
        if (!selected) return;
        try {
            const parsed = parseCatalog(await selected.text());
            if (ticket !== generation) return;
            if (parsed.error) {message(error,'imp.' + parsed.error); return;}
            const db = getDatabase();
            if (!db) {message(error,'storageError'); return;}
            const existing = await listModels(db);
            if (ticket !== generation) return;
            entries = parsed.entries;
            render(planCatalog(entries,existing));
        } catch { if (ticket === generation) message(error,'imp.readError'); }
    };
    submit.onclick = async () => {
        if (submit.disabled || writing) return;
        writing = true; submit.disabled = true; file.disabled = true; $('import-close').disabled = true;
        message(error,null);
        try {
            const result = await commitCatalog(getDatabase(),entries,preview);
            if (result.changed) {
                render(result.plan); message(error,'imp.changed'); return;
            }
            const skipped = result.plan.filter(row => row.state === 'duplicate').length;
            $('import-result').textContent = t('imp.added',result.added) + ' · ' + t('imp.skipped',skipped);
            dialog.close();
            await onChange();
        } catch {
            render(preview); message(error,'storageError');
        } finally {
            writing = false; file.disabled = false; $('import-close').disabled = false;
        }
    };
}
