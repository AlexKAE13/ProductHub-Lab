import test from 'node:test';
import assert from 'node:assert/strict';
import {matrixRows,selectionIssue} from '../../main/resources/static/js/configurator/matrix.js';

const model = (id,values = {},profile = 'mes',subtype) => ({id,profile,values,subtype});
test('five slots, compatible profiles and explicitly typed accessories', () => {
    const picked = [1,2,3,4,5].map(id => model(id));
    assert.equal(selectionIssue(picked.slice(1),picked[0]),'');
    assert.equal(selectionIssue(picked,model(6)),'limit');
    assert.equal(selectionIssue(picked.slice(0,1),picked[0]),'selected');
    assert.equal(selectionIssue([model(1)],model(2,{},'ap')),'incompatible');
    assert.equal(selectionIssue([],model(1,{},'ant_mount')),'missingSubtype');
    assert.equal(selectionIssue([model(1,{},'ant_mount','mount')],model(2,{},'ant_mount','antenna')),'incompatible');
});
test('differences distinguish false, zero, NA and missing; empty on all devices stays hidden', () => {
    const data = [model(1,{'mes.macsec':false,'mes.poe_budget':0,'mes.role':{status:'na'},'mes.oob':{status:'unknown'}}),
        model(2,{'mes.macsec':true,'mes.role':{status:'conflict'}})];
    const rows = new Map(matrixRows('mes',data,true).map(row => [row.field.key,row]));
    assert.equal(rows.get('mes.macsec').review,false);
    assert.deepEqual(rows.get('mes.poe_budget').values,[0,undefined]);
    assert.ok(rows.get('mes.poe_budget').review);
    assert.ok(rows.get('mes.role').review);
    assert.ok(!rows.has('mes.oob'));
});
test('canonical values and sets suppress false differences; incompatible measurements require review', () => {
    const row = (context,value) => ({context,value});
    const a = model(1,{'esr.ipsec':[row('IMIX · Мбит/с',1000)],'common.mount':['Стена','Стойка']},'esr');
    const b = model(2,{'esr.ipsec':[row('IMIX · Гбит/с',1)],'common.mount':['стойка','стена']},'esr');
    assert.deepEqual(matrixRows('esr',[a,b],true),[]);
    assert.equal(matrixRows('esr',[a,b],false).length,2);
    b.values['esr.ipsec'] = [row('1518B · Гбит/с',1)];
    assert.equal(matrixRows('esr',[a,b],true)[0].review,true);
});
