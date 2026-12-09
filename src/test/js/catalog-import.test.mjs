import test from 'node:test';
import assert from 'node:assert/strict';
import {catalogFile, parseCatalog, planCatalog} from '../../main/resources/static/js/configurator/catalog-file.js';

const base = {profile:'mes',origin:'eltex',vendor:'Eltex',model:'Test-1',part:'P1',revision:'A'};
const parse = (...models) => parseCatalog(JSON.stringify(catalogFile(models))).entries;
test('v1 backup and cards prepared from a datasheet share the same envelope', () => {
    const values = {'mes.poe_budget':0,'mes.macsec':false,'common.temp_oper':{min:-20,max:0},
        'mes.downlink':[{context:'RJ-45 1G',value:24,pool:'A'}],'mes.role':'Доступ',
        'common.mount':['Стена'],'common.release_sw':'v1','mes.poe_ports':{status:'conflict'}};
    const [backup,fresh] = parse({...base,id:'saved',values,version:4,identity:['old']},base);
    assert.deepEqual(backup.errors,[]);
    assert.deepEqual(backup.card.values,values);
    assert.equal(backup.card.id,'saved');
    assert.equal(backup.card.version,undefined);
    assert.equal(backup.card.identity,undefined);
    assert.ok(fresh.card.id); assert.deepEqual(fresh.card.values,{});
    assert.ok(parseCatalog('\uFEFF' + JSON.stringify(catalogFile([]))).entries);
});
test('invalid file envelope is rejected before planning any writes', () => {
    assert.equal(parseCatalog('{').error,'json');
    for (const patch of [{kind:'other'},{version:'1'},{dictionaryVersion:'0.2'},{models:{}}]) {
        assert.ok(parseCatalog(JSON.stringify({...catalogFile([]),...patch})).error);
    }
});
test('reports card, field and expected unit, validates duplicates before skipping', () => {
    const bad = {...base,source:'file:///tmp/test',values:{'mes.poe_budget':'100 кг','common.temp_oper':{min:10,max:5},
        'ap.phy':3,'mes.macsec':'false','mes.downlink':[{context:'1G',value:-1}], 'mes.poe_ports':{status:'absent'}}};
    const [row] = planCatalog(parse(bad),[base]);
    assert.equal(row.state,'invalid');
    assert.deepEqual(new Set(row.errors.map(e=>e.path)),new Set(['source',...Object.keys(bad.values).map(k=>'values.'+k)]));
    assert.equal(row.errors.find(e=>e.path.endsWith('poe_budget')).unit,'Вт');
    assert.ok(row.label.includes('Test-1'));
    for (const patch of [{profile:'__proto__'},{values:[]},{vendor:7},{origin:'unknown'},{subtype:'mount'},{id:''}])
        assert.ok(parse({...base,...patch})[0].errors.length);
});
test('detects duplicates within the file and against the catalog and keeps different revisions', () => {
    const entries = parse(base,{...base,vendor:' ELTEX ',model:'Test‑1'},{...base,revision:'B'});
    assert.deepEqual(planCatalog(entries,[]).map(r=>r.state),['new','duplicate','new']);
    assert.deepEqual(planCatalog(entries,[{...base,id:'other'}]).map(r=>r.state),['duplicate','duplicate','new']);
});
test('conflicting IDs identify an error, even if a preceding row was a duplicate', () => {
    const entries = parse({...base,id:'a'},{...base,id:'b'},{...base,id:'b',revision:'B'});
    assert.deepEqual(planCatalog(entries,[]).map(r=>r.state),['new','duplicate','invalid']);
    assert.equal(planCatalog(entries,[{...base,id:'a',model:'different'}])[0].errors[0].code,'collision');
});
