import test from 'node:test';
import assert from 'node:assert/strict';
import {profiles} from '../../main/resources/static/js/configurator/dictionary.js';
import {definitions, fieldsFor, totals, eligible, evaluate, boundsValid, numberOf, naturalKey} from '../../main/resources/static/js/configurator/selection.js';

const model = (values = {}, meta = {}) => ({origin:'eltex', profile:'mes', values, ...meta});
const state = (values, rules) => evaluate(model(values),rules).status;
const ports = [
    {key:'mes.downlink', context:'RJ-45 1G', min:24},
    {key:'mes.uplink', context:'SFP+ 10G', min:4}
];
test('all profiles and stable keys have a supported control or an explicit matrix-only definition', () => {
    assert.equal(Object.keys(profiles).length - 1,29);
    assert.equal(definitions.size,466);
    for (const [id] of Object.entries(profiles).filter(([id]) => id !== 'common')) {
        for (const f of fieldsFor(id)) {
            assert.ok(['number','range','boolean','enum','enum_set','records','text'].includes(f.type));
            assert.equal(f.operators.length === 0, f.priority === 'compare_only');
        }
    }
});
test('counts include competitors and revisions, tender pool selects only active Eltex of this profile', () => {
    assert.deepEqual(totals([]),{total:0,ours:0,others:0});
    const rows = [model(),model({}, {origin:'competitor'}),model({'common.lifecycle':'Снято с производства'}),model({},{profile:'ap'})];
    assert.deepEqual(totals(rows),{total:4,ours:3,others:1});
    assert.deepEqual(eligible(rows,'mes',false),[rows[0]]);
    assert.equal(eligible(rows,'mes',true).length,2);
    assert.notDeepEqual(naturalKey({...rows[0],revision:'A'}),naturalKey({...rows[0],revision:'B'}));
});
test('temperature coverage and precedence of confirmed failures', () => {
    const rules = [{key:'common.temp_oper',min:0,max:45}];
    assert.equal(state({'common.temp_oper':{min:0,max:45}},rules),'pass');
    assert.equal(state({'common.temp_oper':{min:5,max:40}},[...rules,{key:'mes.poe_budget',min:200}]),'fail');
    for (const value of [undefined,{status:'conflict'},{status:'incomparable'}])
        assert.equal(state({'common.temp_oper':value},rules),'gap');
    assert.equal(state({'common.temp_oper':{status:'na'}},rules),'fail');
    assert.equal(state({'mes.poe_budget':0},[{key:'mes.poe_budget',max:0}]),'pass');
    assert.equal(boundsValid(10,0),false);
    assert.equal(Number.isNaN(numberOf('1x')),true);
});
test('OR and all-selected within a field, AND between fields', () => {
    const p = {key:'mes.poe_std',choices:['af','at']}, facts = {'mes.poe_std':['at'],'mes.poe_budget':200};
    assert.equal(state(facts,[p,{key:'mes.poe_budget',min:200}]),'pass');
    assert.equal(state(facts,[p,{key:'mes.poe_budget',min:201}]),'fail');
    assert.equal(state(facts,[{...p,all:true}]),'fail');
});
test('ports require role, speed and connector on the same row', () => {
    const a = {context:'RJ-45 1G',value:24}, b = {context:'SFP+ 10G',value:4};
    assert.equal(state({'mes.downlink':[a],'mes.uplink':[b]},ports),'pass');
    assert.equal(state({'mes.downlink':[{...a,context:'RJ-45 100M'},b],'mes.uplink':[b]},ports),'fail');
    assert.equal(state({'mes.downlink':[a]},ports),'gap');
});
test('one shared Combo group cannot meet two simultaneous demands', () => {
    const rules = ports.map(rule => ({...rule,min:4}));
    const a = {context:'RJ-45 1G',value:4,pool:'A'}, b = {context:'SFP+ 10G',value:4,pool:'A'};
    assert.equal(state({'mes.downlink':[a],'mes.uplink':[b]},rules),'fail');
    const facts = {'mes.downlink':[a,{...a,pool:''}],'mes.uplink':[b]};
    assert.equal(state(facts,rules),'pass');
    assert.equal(state(facts,[...rules].reverse()),'pass');
});
test('equal throughput units match only within the same metric and context', () => {
    const rule = {key:'esr.ipsec',context:'IMIX aggregate · Мбит/с',min:1000};
    assert.equal(state({'esr.ipsec':[{context:'IMIX aggregate · Гбит/с',value:1}]},[rule]),'pass');
    assert.equal(state({'esr.one_tunnel':[{context:rule.context,value:1000}]},[rule]),'gap');
    assert.equal(state({'esr.ipsec':[{context:'1518B aggregate · Мбит/с',value:1000}]},[rule]),'gap');
});
