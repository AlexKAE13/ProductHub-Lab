import {profiles} from './dictionary.js';

export const definitions = new Map(Object.values(profiles).flat().map(field => [field.key, field]));
export const identityFields = new Set(['common.vendor', 'common.model', 'common.part_number', 'common.hw_revision']);
export const fieldsFor = profile => [...profiles[profile], ...profiles.common];
export const norm = value => String(value ?? '').normalize('NFKC').toLowerCase()
    .replace(/[‐‑‒–—−]/g, '-').trim().replace(/\s+/g, ' ');
export const searchKey = value => norm(value).replace(/[\s-]/g, '');
export const totals = models => {
    const ours = models.filter(model => model.origin === 'eltex').length;
    return {total: models.length, ours, others: models.length - ours};
};
export function naturalKey(model) {
    return [model.profile, model.vendor, model.model, model.part, model.revision].map(norm);
}
export function readValue(model, key) {
    const metadata = {'common.vendor': model.vendor, 'common.model': model.model,
        'common.part_number': model.part, 'common.hw_revision': model.revision};
    return identityFields.has(key) ? metadata[key] : model.values[key];
}
export function eligible(models, profile, archives) {
    return models.filter(model => model.origin === 'eltex' && model.profile === profile &&
        (archives || !/архив|снят|прекращен/.test(norm(model.values['common.lifecycle']))));
}
export function numberOf(text) {
    const s = String(text).trim().replace(',', '.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(s)) return NaN;
    const value = Number(s);
    return Number.isFinite(value) ? value : NaN;
}
export function boundsValid(min, max) {
    return (min == null || Number.isFinite(min)) && (max == null || Number.isFinite(max)) &&
        (min == null || max == null || min <= max);
}
const within = (value, rule) => (rule.min == null || value >= rule.min) &&
    (rule.max == null || value <= rule.max);

export function measurement(context, value) {
    const label = norm(context);
    const unit = label.match(/(?:^|[·\s])(гбит\/с|мбит\/с|gbit\/s|mbit\/s)$/);
    if (!unit) return {context: label, value, scale: 1};
    const scale = ['гбит/с', 'gbit/s'].includes(unit[1]) ? 1000 : 1;
    return {context: label.slice(0, unit.index).trim() + ' · Mbps', value: value * scale, scale};
}

function portInventory(rows, context) {
    const capacity = new Map();
    for (const [index, row] of rows.entries()) {
        if (norm(row.context) !== norm(context)) continue;
        const id = row.pool ? 'combo:' + norm(row.pool) : 'row:' + index;
        capacity.set(id, Math.max(capacity.get(id) ?? 0, row.value));
    }
    return capacity;
}

// A physical Combo group can serve several alternatives, up to its shared capacity.
// Allocate jointly so that the result does not depend on the order of requirements.
function enoughSharedPorts(requests) {
    const graph = new Map();
    function edge(from, to, capacity) {
        if (!graph.has(from)) graph.set(from, new Map());
        if (!graph.has(to)) graph.set(to, new Map());
        graph.get(from).set(to, capacity);
        graph.get(to).set(from, 0);
    }
    const pools = new Map();
    let remaining = 0;
    for (const [index, {rule, inventory}] of requests.entries()) {
        const demand = rule.min ?? 0;
        remaining += demand;
        edge('source', index, demand);
        for (const [id, size] of inventory) {
            const pool = id.startsWith('combo:') ? id : rule.key + ':' + id;
            pools.set(pool, Math.max(pools.get(pool) ?? 0, size));
            edge(index, pool, size);
        }
    }
    for (const [pool, size] of pools) edge(pool, 'sink', size);
    while (remaining > 0) {
        const queue = ['source'], parent = new Map([['source', null]]);
        for (const node of queue) {
            if (parent.has('sink')) break;
            for (const [next, capacity] of graph.get(node)) {
                if (capacity > 0 && !parent.has(next)) { parent.set(next, node); queue.push(next); }
            }
        }
        if (!parent.has('sink')) return false;
        let delta = remaining;
        for (let n = 'sink'; n !== 'source'; n = parent.get(n)) delta = Math.min(delta, graph.get(parent.get(n)).get(n));
        for (let n = 'sink'; n !== 'source'; n = parent.get(n)) {
            const previous = parent.get(n);
            graph.get(previous).set(n, graph.get(previous).get(n) - delta);
            graph.get(n).set(previous, graph.get(n).get(previous) + delta);
        }
        remaining -= delta;
    }
    return true;
}

function check(field, rule, value, ports) {
    if (value == null || value === '') return 'gap';
    if (value.status) return value.status === 'na' ? 'fail' : 'gap';
    let matches;
    switch (field.type) {
        case 'boolean': case 'enum': case 'enum_set': {
            const facts = [].concat(value).map(norm);
            const test = choice => facts.includes(norm(choice));
            matches = rule.all ? rule.choices.every(test) : rule.choices.some(test);
            break;
        }
        case 'text': matches = norm(value).includes(norm(rule.query)); break;
        case 'number': matches = within(value, rule); break;
        case 'range':
            matches = (rule.min == null || value.min <= rule.min) && (rule.max == null || value.max >= rule.max);
            break;
        case 'records': {
            if (field.ports) {
                const inventory = portInventory(value, rule.context);
                matches = within([...inventory.values()].reduce((sum, size) => sum + size, 0), rule);
                if (matches) ports.push({inventory, rule});
            } else {
                const wanted = measurement(rule.context, 0);
                const found = value.map(row => measurement(row.context, row.value))
                    .filter(row => row.context === wanted.context);
                if (!found.length || new Set(found.map(row => row.value)).size > 1) return 'gap';
                matches = within(found[0].value / wanted.scale, rule);
            }
            break;
        }
        default: return 'gap';
    }
    return matches ? 'pass' : 'fail';
}

export function evaluate(model, rules) {
    const ports = [];
    const reasons = rules.map(rule => {
        const value = readValue(model, rule.key);
        return {key: rule.key, rule, value, status: check(definitions.get(rule.key), rule, value, ports)};
    });
    if (ports.length > 1 && !enoughSharedPorts(ports)) reasons.push({key: 'comboFail', status: 'fail'});
    const status = reasons.some(reason => reason.status === 'fail') ? 'fail'
        : reasons.some(reason => reason.status === 'gap') ? 'gap' : 'pass';
    return {model, status, reasons};
}
