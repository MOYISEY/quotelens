import test from 'node:test';
import assert from 'node:assert/strict';
import { compare } from '../src/engine.js';
import { quoteReview, issueMessage, reviewText } from '../src/review.js';
import { backup, restore, exportInputCSV, importInputCSV, saveLocal, readLocal } from '../src/io.js';
import { everydayBasket } from './fixtures.mjs';
import { boot, storageHub } from './support/controller-harness.mjs';

const model = state => quoteReview(state, compare(state));
const supplier = (review, id = 'budget') => review.suppliers.find(value => value.id === id);
const entry = (review, code, id = 'budget') => supplier(review, id).entries.find(value => value.issue.code === code);

test('review is derived from actual exclusion issues; unknown delivery is never a zero or a complete quote', () => {
  const state = everydayBasket(), result = compare(state), before = backup(state);
  const review = quoteReview(state, result);
  assert.equal(review.issueCount, 1); assert.equal(supplier(review).eligible, false);
  assert.deepEqual(entry(review, 'shipping').target, { scope: 'supplier', id: 'budget', field: 'shipping' });
  assert.equal(backup(state), before); assert.equal(result.offers[2].shipping, null);
  assert.equal(reviewText(state, result, 'en').includes('268.00'), false);
});

test('unknown -> explicit zero -> unknown repeatedly changes derived review without changing stored semantics', () => {
  const state = everydayBasket();
  for (const [value, count] of [['', 1], ['0', 0], ['', 1], ['0', 0]]) {
    state.suppliers[2].shipping = value;
    assert.equal(model(state).issueCount, count); assert.equal(state.suppliers[2].shipping, value);
    assert.equal(supplier(model(state)).eligible, value === '0');
  }
});

test('all cost blockers and manual confirmation are included, not the first three', () => {
  const state = everydayBasket(), s = state.suppliers[2];
  Object.assign(s, { shipping: '', fees: '-1', minimum: '', discount: '100.01', costsConfirmed: false });
  const review = model(state);
  assert.deepEqual(supplier(review).entries.map(value => value.issue.code), ['shipping', 'fees', 'minimum', 'discount', 'costs']);
  for (const [code, field] of [['shipping','shipping'],['fees','fees'],['minimum','minimum'],['discount','discount'],['costs','costsConfirmed']])
    assert.equal(entry(review, code).target.field, field);
  const txt = reviewText(state, compare(state), 'en');
  assert.equal(txt.split('[ ] ').length - 1, 5);
  assert.match(txt, /Completeness of mandatory costs is not confirmed/);
});

test('shared basket blockers are presented once and point at name/spec/quantity without multiplication by suppliers', () => {
  const state = everydayBasket(); state.items[0].spec = '';
  let review = model(state);
  assert.equal(review.basket.length, 1); assert.equal(review.basket[0].target.field, 'spec');
  assert.ok(review.suppliers.every(s => s.entries.every(e => e.issue.code !== 'itemSpec')));
  state.items[0].name = '';
  assert.equal(model(state).basket[0].target.field, 'name');
  state.items[0].quantity = '0'; review = model(state);
  assert.equal(review.basket.find(e => e.issue.code === 'quantity').target.field, 'quantity');
  assert.equal(entry(review, 'lineNumbers'), undefined, 'shared invalid quantity is not repeated as a supplier numeric issue');
  assert.ok(review.suppliers.every(s => s.eligible === false));
});

test('the first invalid numeric field is focused using existing strict price, pack, MOQ and basis rules', () => {
  for (const [patch, expected] of [
    [{ price: '' }, 'price'], [{ price: '-1' }, 'price'], [{ price: '1e2' }, 'price'],
    [{ pack: '0' }, 'pack'], [{ pack: '-1' }, 'pack'], [{ pack: '1.5' }, 'pack'],
    [{ moq: '' }, 'moq'], [{ moq: '-1' }, 'moq'], [{ moq: '1000001' }, 'moq'],
    [{ basis: 'other' }, 'basis'],
  ]) {
    const state = everydayBasket(); Object.assign(state.suppliers[2].lines.notebook, patch);
    assert.equal(entry(model(state), 'lineNumbers').target.field, expected, JSON.stringify(patch));
  }
  const state = everydayBasket(); state.suppliers[2].lines.notebook.price = '0';
  assert.equal(entry(model(state), 'lineNumbers'), undefined);
});

test('stock shortages, invalid stock, units and comparability link to their original fields', () => {
  const state = everydayBasket(), quote = state.suppliers[2].lines.notebook;
  quote.available = '0'; assert.equal(entry(model(state), 'stock').target.field, 'available');
  quote.available = '-1'; assert.equal(entry(model(state), 'stockNumber').target.field, 'available');
  quote.unit = 'pair'; assert.equal(entry(model(state), 'unit').target.field, 'unit');
  quote.confirmed = false; assert.equal(entry(model(state), 'confirm').target.field, 'confirmed');
  quote.spec = ''; assert.equal(entry(model(state), 'confirm').target.field, 'spec');
});

test('currency, supplier name and unmet MOQ money minimum remain blockers with no automatic conversion or top-up', () => {
  const state = everydayBasket(); Object.assign(state.suppliers[2], { name: '', currency: 'USD', minimum: '999' });
  const review = model(state);
  assert.equal(entry(review, 'currency').target.field, 'currency');
  assert.equal(entry(review, 'supplierName').target.field, 'name');
  assert.equal(entry(review, 'minimumUnmet').target.field, 'minimum');
  assert.equal(supplier(review).eligible, false);
});

test('missing lines have honest checklist text and no invented field, quantity or zero price', () => {
  const state = everydayBasket(); delete state.suppliers[2].lines.notebook;
  assert.equal(entry(model(state), 'missing').target, null);
  const text = reviewText(state, compare(state), 'en');
  assert.match(text, /Missing item offer/); assert.doesNotMatch(text, /0\.00/);
});

test('a complete checklist describes eligibility, not verified stock or a guaranteed winner; tied totals are unchanged', () => {
  const state = everydayBasket(); state.suppliers[2].shipping = '92'; state.suppliers[1].shipping = '60';
  const result = compare(state), before = result.winners.slice();
  assert.equal(result.winners.length, 3);
  assert.equal(model(state).issueCount, 0);
  const text = reviewText(state, result, 'en');
  assert.match(text, /No blocking checks remain/); assert.match(text, /does not verify real prices, availability or quality/);
  assert.equal(text.includes('[ ]'), false); assert.deepEqual(result.winners, before);
});

test('RU/EN text keeps Unicode, quotes and names, flattens embedded newlines, and is explicitly a local manual checklist', () => {
  const state = everydayBasket(); state.title = 'Тест «A», "B"\nnew line'; state.suppliers[2].name = '=Local, "Пример"';
  const en = reviewText(state, compare(state), 'en'), ru = reviewText(state, compare(state), 'ru');
  assert.match(en, /Тест «A», "B" new line/); assert.match(en, /=Local, "Пример"/);
  assert.match(en, /Nothing has been sent/); assert.match(ru, /Ничего не отправлено/);
  assert.match(ru, /Доставка неизвестна/); assert.match(en, /Delivery is unknown/);
  assert.match(issueMessage({ code: 'unrecognized' }, state), /unrecognized/);
});

test('review, navigation targets and TXT generation do not mutate frozen state or result', () => {
  const freeze = value => { if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); } return value; };
  const state = freeze(everydayBasket()), result = freeze(compare(state)), expected = model(state);
  assert.deepEqual(quoteReview(state, result), expected); assert.match(reviewText(state, result, 'en'), /Delivery is unknown/);
});

test('JSON, CSV reconfirmation and saved restore recompute the same review; the existing backup schema stays exact', () => {
  const state = everydayBasket(), expected = model(state), data = backup(state);
  assert.deepEqual(model(restore(data)), expected);
  const csv = importInputCSV(exportInputCSV(state));
  assert.ok(model(csv).issueCount > expected.issueCount);
  for (const s of csv.suppliers) { s.costsConfirmed = true; for (const q of Object.values(s.lines)) q.confirmed = true; }
  assert.deepEqual(model(csv), expected);
  const values = new Map(), storage = { getItem: key => values.get(key) ?? null, setItem: (key, value) => values.set(key, value) };
  assert.equal(saveLocal(storage, state), true); assert.deepEqual(model(readLocal(storage)), expected);
  assert.equal(backup(state), data); assert.equal(backup(readLocal(storage)), data);
});

test('actual controller: repeated TXT exports after quota failure keep dirty/unload protection and never overwrite saved data', async () => {
  const initial = everydayBasket(); initial.lang = 'en';
  const hub = storageHub(initial), ui = await boot(hub), original = [...hub.records.entries()];
  hub.denyWrite = true;
  const changed = structuredClone(initial); changed.title = 'UNSAVED_REVIEW_SYNTHETIC';
  ui.replace(changed);
  assert.equal(ui.inspect().dirty, true);
  for (let n = 0; n < 2; n++) {
    ui.click('download-review');
    const file = ui.downloads.at(-1);
    assert.equal(file.handedOff, true);
    assert.match(await file.blob.text(), /UNSAVED_REVIEW_SYNTHETIC/);
    assert.equal(ui.inspect().dirty, true); assert.equal(ui.unload().prevented, true);
    assert.deepEqual([...hub.records.entries()], original);
  }
  hub.denyWrite = false; ui.click('retry-save');
  assert.equal(ui.inspect().dirty, false); assert.equal(ui.unload().prevented, false);
});
