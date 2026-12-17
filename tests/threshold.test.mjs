import test from 'node:test';
import assert from 'node:assert/strict';
import { compare, blankSupplier, decimal } from '../src/engine.js';
import { deliveryThreshold, DELIVERY_LIMIT_CENTS } from '../src/threshold.js';
import { backup, restore, exportInputCSV, importInputCSV, report, saveLocal, readLocal } from '../src/io.js';
import { everydayBasket } from './fixtures.mjs';
import { readFileSync } from 'node:fs';
const view = state => deliveryThreshold(state, compare(state), 'budget');

function tiny(referencePrice = '1.0050', candidatePrice = '1') {
  const items = [{ id: 'part', name: 'Part', spec: 'Model T', quantity: '1', unit: 'pcs' }];
  const suppliers = ['north','budget'].map((id, index) => ({ ...blankSupplier(id,'RUB',items), name:id,
    shipping:index ? '' : '0', costsConfirmed:true, lines:{ part:{ price:index ? candidatePrice : referencePrice,
      basis:'unit',pack:'1',moq:'0',available:'',unit:'pcs',spec:'Model T',confirmed:true } } }));
  return { version:1,title:'Synthetic threshold',currency:'RUB',lang:'en',demo:false,items,suppliers };
}

test('unknown delivery:360 reference -268 entered base =92 tie;91.99 is the last strictly cheaper amount', () => {
  const state=everydayBasket(), before=backup(state), result=compare(state), value=deliveryThreshold(state,result,'budget');
  assert.equal(value.kind,'positive'); assert.equal(value.base,26800n); assert.equal(value.referenceTotal,36000n);
  assert.equal(value.tieAt,9200n); assert.equal(value.maxStrictlyCheaper,9199n); assert.deepEqual(value.referenceIds,['north']);
  assert.equal(result.offers[2].total,null); assert.equal(result.offers[2].eligible,false); assert.deepEqual(result.winners,['north']);
  assert.equal(backup(state),before);
});

test('cent boundaries are checked against actual calculator totals, without assigning an assumed delivery', () => {
  const state=everydayBasket();
  for (const [shipping, delta] of [['91.99',-1n],['92',0n],['92.01',1n]]) {
    const copy=structuredClone(state); copy.suppliers[2].shipping=shipping;
    assert.equal(compare(copy).offers[2].total-36000n,delta);
    assert.equal(view(copy).kind,'known');
  }
  assert.equal(state.suppliers[2].shipping,''); assert.equal(compare(state).offers[2].total,null);
});

test('fees and rounded discounts all enter the base exactly:326.19 -(268 -26.83 +4.56)=80.46', () => {
  const state=everydayBasket();
  Object.assign(state.suppliers[0],{ fees:'1.23',discount:'10.01' });
  Object.assign(state.suppliers[2],{ fees:'4.56',discount:'10.01' });
  const value=view(state);
  assert.equal(value.referenceTotal,32619n); assert.equal(value.discount,2683n);
  assert.equal(value.fees,456n); assert.equal(value.base,24573n); assert.equal(value.tieAt,8046n);
  assert.equal(value.maxStrictlyCheaper,8045n);
});

test('half-up line rounding yields a one-cent threshold: only explicit free delivery can be lower', () => {
  const value=view(tiny());
  assert.equal(value.referenceTotal,101n); assert.equal(value.base,100n);
  assert.equal(value.tieAt,1n); assert.equal(value.maxStrictlyCheaper,0n); assert.equal(value.kind,'positive');
});

test('zero threshold only ties at0; a negative threshold never suggests a negative delivery or cheaper range', () => {
  let value=view(tiny('1','1'));
  assert.equal(value.kind,'zero'); assert.equal(value.tieAt,0n); assert.equal(value.maxStrictlyCheaper,null);
  value=view(tiny('1','1.0050'));
  assert.equal(value.kind,'already-higher'); assert.equal(value.tieAt,-1n); assert.equal(value.maxStrictlyCheaper,null);
});

test('zero reference and100% goods discount remain exact and cannot manufacture a negative base', () => {
  const state=tiny('0','10'); state.suppliers[1].discount='100';
  const value=view(state); assert.equal(value.kind,'zero'); assert.equal(value.base,0n); assert.equal(value.tieAt,0n);
  state.suppliers[1].fees='0.01'; assert.equal(view(state).kind,'already-higher');
});

test('the one complete quote is a named benchmark; the basket minimum and winners remain unset', () => {
  const state=everydayBasket(); state.suppliers.splice(1,1);
  const result=compare(state), value=deliveryThreshold(state,result,'budget');
  assert.equal(result.best,null); assert.deepEqual(result.winners,[]);
  assert.equal(value.completeCount,1); assert.equal(value.tieAt,9200n);
});

test('tied complete benchmarks are all named; a cheaper incomplete reference never displaces them', () => {
  const state=everydayBasket(); state.suppliers[1].shipping='60';
  const value=view(state); assert.deepEqual(value.referenceIds,['north','box']); assert.equal(value.tieAt,9200n);
  state.suppliers[0].costsConfirmed=false;
  assert.deepEqual(view(state).referenceIds,['box']);
  state.suppliers[1].costsConfirmed=false;
  assert.deepEqual(view(state),{kind:'unavailable',reason:'no-reference'});
});

test('multiple incomplete suppliers have independent scenarios against complete input, never an invented common winner', () => {
  const state=everydayBasket(); state.suppliers[1].shipping='';
  const result=compare(state), a=deliveryThreshold(state,result,'box'), b=deliveryThreshold(state,result,'budget');
  assert.equal(a.tieAt,6000n); assert.equal(b.tieAt,9200n);
  assert.deepEqual(a.referenceIds,['north']); assert.deepEqual(b.referenceIds,['north']);
  assert.equal(result.best,null); assert.deepEqual(result.winners,[]); assert.equal(result.eligibleCount,1);
});

test('unknown and invalid additional amounts prevent a numeric threshold; no unknown fee becomes zero', () => {
  for (const patch of [{fees:''},{fees:'-1'},{discount:''},{discount:'100.01'},{minimum:''}]) {
    const state=everydayBasket(); Object.assign(state.suppliers[2],patch);
    assert.deepEqual(view(state),{kind:'unavailable',reason:'other-inputs'},JSON.stringify(patch));
  }
});

test('missing price/line, product confirmation, stock shortage, MOQ minimum and mismatches block the scenario', () => {
  const mutations=[
    state=>state.suppliers[2].lines.notebook.price='', state=>delete state.suppliers[2].lines.notebook,
    state=>state.suppliers[2].lines.notebook.confirmed=false, state=>state.suppliers[2].lines.notebook.unit='pair',
    state=>state.suppliers[2].currency='USD', state=>state.suppliers[2].lines.notebook.available='0',
    state=>state.suppliers[2].minimum='999', state=>state.items[0].quantity='0', state=>state.items[0].spec='',
  ];
  for(const mutate of mutations){const state=everydayBasket();mutate(state);assert.equal(view(state).kind,'unavailable');assert.equal(view(state).tieAt,undefined);}
});

test('only a truly blank delivery is a variable: invalid text is blocked and explicit zero/comma amounts are known', () => {
  for(const shipping of [' ','-1','1e2','unknown','100000000.01']) {
    const state=everydayBasket();state.suppliers[2].shipping=shipping;
    assert.deepEqual(view(state),{kind:'unavailable',reason:'delivery-input'});
  }
  for(const shipping of ['0','1,23','100000000']){const state=everydayBasket();state.suppliers[2].shipping=shipping;assert.deepEqual(view(state),{kind:'known'});}
});

test('unconfirmed cost completeness is a conditional assumption, never eligibility or a fabricated extra expense', () => {
  const state=everydayBasket();state.suppliers[2].costsConfirmed=false;
  const value=view(state);assert.equal(value.costsConfirmed,false);assert.equal(value.tieAt,9200n);
  assert.equal(compare(state).offers[2].eligible,false);assert.equal(state.suppliers[2].fees,'0');
  state.suppliers[2].shipping='0';assert.equal(compare(state).offers[2].eligible,false);assert.equal(view(state).kind,'known');
});

test('whole packs/MOQ use already calculated purchase costs:20 required buys24, then MOQ25 buys30', () => {
  const state=JSON.parse(readFileSync(new URL('../examples/reference-20-units.json',import.meta.url),'utf8'));
  state.suppliers[2].shipping='';
  let value=deliveryThreshold(state,compare(state),'C');assert.equal(value.base,36800000n);assert.equal(value.tieAt,1200000n);
  state.suppliers[2].lines.part.moq='25';value=deliveryThreshold(state,compare(state),'C');
  assert.equal(value.base,46000000n);assert.equal(value.tieAt,-8000000n);assert.equal(value.kind,'already-higher');
});

test('delivery cap is explicit: tie at cap is valid; a larger mathematical tie is outside the input domain', () => {
  assert.equal(DELIVERY_LIMIT_CENTS,10000000000n);assert.equal(decimal('100000000',2),DELIVERY_LIMIT_CENTS);
  assert.throws(()=>decimal('100000000.01',2));
  const state=tiny('100000000','0');
  let value=view(state);assert.equal(value.kind,'positive');assert.equal(value.maxStrictlyCheaper,9999999999n);
  state.items[0].quantity='1000000';value=view(state);
  assert.equal(value.kind,'beyond-limit');assert.equal(value.tieAt,10000000000000000n);assert.equal(value.maxStrictlyCheaper,DELIVERY_LIMIT_CENTS);
});

test('frozen state/result are unchanged by repeated threshold derivation', () => {
  const freeze=value=>{if(value&&typeof value==='object'){Object.values(value).forEach(freeze);Object.freeze(value);}return value;};
  const state=freeze(everydayBasket()), result=freeze(compare(state));
  assert.deepEqual(deliveryThreshold(state,result,'budget'),deliveryThreshold(state,result,'budget'));
  assert.equal(result.offers[2].shipping,null);assert.equal(result.offers[2].delta,null);
  assert.deepEqual(deliveryThreshold(state,result,'missing'),{kind:'unavailable',reason:'missing'});
});

test('backup/save/reports preserve unknowns; CSV re-review blocks until products are manually reconfirmed', () => {
  const state=everydayBasket(), expected=view(state), encoded=backup(state);
  assert.deepEqual(view(restore(encoded)),expected);
  const calculation=JSON.parse(report(state));assert.equal(calculation.input.suppliers[2].shipping,'');
  assert.equal(calculation.calculation.offers[2].shipping,null);assert.equal(calculation.calculation.offers[2].total,null);
  const values=new Map(), storage={getItem:key=>values.get(key)??null,setItem:(key,value)=>values.set(key,value)};
  assert.equal(saveLocal(storage,state),true);assert.deepEqual(view(readLocal(storage)),expected);
  const csv=importInputCSV(exportInputCSV(state));assert.equal(view(csv).kind,'unavailable');
  for(const supplier of csv.suppliers){supplier.costsConfirmed=true;for(const quote of Object.values(supplier.lines))quote.confirmed=true;}
  assert.deepEqual(view(csv),expected);assert.equal(backup(state),encoded);
});
