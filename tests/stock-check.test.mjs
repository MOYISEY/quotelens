import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateLine, compare } from '../src/engine.js';
import { previewQuote, stockCheck } from '../src/explain.js';
import { backup, restore, exportInputCSV, importInputCSV, saveLocal, readLocal } from '../src/io.js';
import { everydayBasket } from './fixtures.mjs';

const item = { id: 'part', name: 'Part', spec: 'Synthetic model', quantity: '20', unit: 'pcs' };
const quote = { price: '92000', basis: 'pack', pack: '6', moq: '0', available: '20', unit: 'pcs', spec: item.spec, confirmed: true };
const line = () => calculateLine(item, quote);

test('20 demanded with packs of6 needs24: stock20 is short by4', () => {
  assert.deepEqual(stockCheck('20', line()), { kind: 'short', available: 20n, bought: 24n, missing: 4n });
});
test('stock shortage is not the surplus: stock23 is short1 while surplus is4', () => {
  const calculated = line();
  assert.equal(calculated.surplus, 4n);
  assert.equal(stockCheck('23', calculated).missing, 1n);
});
test('MOQ and whole packs use actual purchase quantity rather than demand', () => {
  const calculated = calculateLine({ ...item, quantity: '2' }, { ...quote, moq: '25' });
  assert.equal(calculated.bought, 30n);
  assert.deepEqual(stockCheck('29', calculated), { kind: 'short', available: 29n, bought: 30n, missing: 1n });
});
test('blank is unchecked; explicit zero and leading zeroes are known zero', () => {
  assert.deepEqual(stockCheck('', line()), { kind: 'unchecked' });
  for (const value of ['0', '00']) assert.deepEqual(stockCheck(value, line()), { kind: 'short', available: 0n, bought: 24n, missing: 24n });
});
test('invalid stock is not silently treated as unknown or zero', () => {
  for (const value of [' ', '-1', '1.5', '1e2', '20x', '1000001', null, 0]) {
    assert.deepEqual(stockCheck(value, line()), { kind: 'invalid' });
  }
  assert.equal(stockCheck(' 24 ', line()).kind, 'sufficient');
});
test('blank price or incompatible units cannot invent a purchase quantity for stock', () => {
  for (const patch of [{ price: '' }, { price: '-1' }, { unit: 'pair' }, { pack: '0' }]) {
    const preview = previewQuote(item, { ...quote, ...patch });
    assert.equal(preview.kind, 'invalid');
    const stock = stockCheck('20', preview.line);
    assert.deepEqual(stock, { kind: 'pending', available: 20n });
  }
  assert.deepEqual(stockCheck('-1', undefined), { kind: 'invalid' });
});
test('enough entered stock is only a stock check; unknown delivery still excludes the quote', () => {
  const state = everydayBasket(), supplier = state.suppliers[2];
  supplier.lines.notebook.available = '24';
  const before = backup(state), calculation = compare(state);
  assert.equal(stockCheck('24', calculateLine(state.items[0], supplier.lines.notebook)).kind, 'sufficient');
  assert.equal(calculation.offers[2].shipping, null);
  assert.equal(calculation.offers[2].eligible, false);
  assert.deepEqual(compare(state), calculation); assert.equal(backup(state), before);
});
test('large allowed quantities retain exact BigInt shortage', () => {
  const calculated = calculateLine({ ...item, quantity: '1000000' }, { ...quote, pack: '999999' });
  assert.deepEqual(stockCheck('1000000', calculated), { kind: 'short', available: 1000000n, bought: 1999998n, missing: 999998n });
});
test('JSON/CSV/storage restoration derives the same hint without altering inputs or trust', () => {
  const state = everydayBasket(); state.suppliers[1].lines.notebook.available = '20';
  const check = value => stockCheck(value.suppliers[1].lines.notebook.available, calculateLine(value.items[0], value.suppliers[1].lines.notebook));
  const expected = { kind: 'short', available: 20n, bought: 24n, missing: 4n };
  assert.deepEqual(check(restore(backup(state))), expected);
  const csv = importInputCSV(exportInputCSV(state)); assert.deepEqual(check(csv), expected);
  assert.equal(compare(csv).best, null); assert.equal(csv.suppliers[1].lines.notebook.confirmed, false);
  const records = new Map(), storage = { getItem: key => records.get(key) ?? null, setItem: (key, value) => records.set(key, value) };
  assert.equal(saveLocal(storage, state), true); assert.deepEqual(check(readLocal(storage)), expected);
  assert.equal(state.suppliers[1].lines.notebook.available, '20');
});
