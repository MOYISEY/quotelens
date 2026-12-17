// Read-only review derived from the calculation's actual issues. No new eligibility
// rules, numeric defaults, saved state or network side effects live here.
import { decimal, integer } from './engine.js';
const text = (lang, ru, en) => lang === 'ru' ? ru : en;

export function issueMessage(issue, state, lang = state.lang) {
  const t = (ru, en) => text(lang, ru, en);
  const labels = {
    currency: t('Валюта отличается. Пересчёта курсов нет.', 'Different currency. No exchange conversion.'),
    quantity: t('Требуемое количество: целое число от 1 до 1 000 000.', 'Required quantity must be an integer from 1 to 1,000,000.'),
    itemSpec: t('Укажите название и спецификацию товара.', 'Enter the item name and specification.'),
    unit: t('Единицы не совпадают. Подтвердите данные вручную.', 'Units do not match. Review the source manually.'),
    supplierName: t('Укажите название поставщика.', 'Enter a supplier name.'),
    missing: t('Нет предложения на товар.', 'Missing item offer.'),
    lineNumbers: t('Проверьте цену (до 4 знаков), упаковку ≥ 1 и MOQ ≥ 0. Количества целые.', 'Check price (up to 4 decimals), pack ≥ 1 and MOQ ≥ 0. Quantities must be integers.'),
    confirm: t('Подтвердите одинаковый товар и качество.', 'Confirm the same product and quality.'),
    shipping: t('Доставка неизвестна или некорректна. Для бесплатной укажите 0.', 'Delivery is unknown or invalid. Enter 0 for free delivery.'),
    fees: t('Обязательные сборы неизвестны или некорректны.', 'Mandatory fees are unknown or invalid.'),
    minimum: t('Минимальная сумма товаров неизвестна или некорректна.', 'Minimum goods amount is unknown or invalid.'),
    discount: t('Скидка должна быть от 0 до 100%, до 2 знаков.', 'Discount must be 0–100%, up to 2 decimals.'),
    costs: t('Не подтверждены все обязательные расходы.', 'Completeness of mandatory costs is not confirmed.'),
    minimumUnmet: t('Минимальная сумма заказа не достигнута. Автодобора нет.', 'Minimum goods order is not met. No automatic top-up.'),
    stock: t('Недостаточно доступного количества с учётом упаковок.', 'Available stock cannot cover the required packs.'),
    stockNumber: t('Наличие: целое число ≥ 0 или пустое поле.', 'Stock must be an integer ≥ 0, or blank.')
  };
  const item = state.items.find(value => value.id === issue.itemId);
  return `${item ? item.name + ': ' : ''}${labels[issue.code] || issue.code}`;
}

function targetFor(issue, state, supplierId = null) {
  const item = state.items.find(value => value.id === issue.itemId);
  if (supplierId === null) {
    if (issue.code === 'currency') return { scope: 'state', field: 'currency' };
    if (!item) return null;
    const field = { quantity: 'quantity', unit: 'unit', itemSpec: item.name.trim() ? 'spec' : 'name' }[issue.code];
    return field ? { scope: 'item', id: item.id, field } : null;
  }
  const fields = { supplierName: 'name', currency: 'currency', shipping: 'shipping', fees: 'fees',
    discount: 'discount', minimum: 'minimum', minimumUnmet: 'minimum', costs: 'costsConfirmed' };
  if (fields[issue.code]) return { scope: 'supplier', id: supplierId, field: fields[issue.code] };
  const quote = state.suppliers.find(value => value.id === supplierId)?.lines[item?.id];
  if (!item || !quote) return null;
  if (issue.code === 'lineNumbers') {
    // The engine groups numeric line errors; locate the first invalid field with
    // the same strict parsers, without repairing its value or redoing money.
    try { integer(item.quantity, { positive: true }); }
    catch { return { scope: 'item', id: item.id, field: 'quantity' }; }
    const checks = [['price', () => decimal(quote.price, 4)], ['pack', () => integer(quote.pack, { positive: true })],
      ['moq', () => integer(quote.moq)], ['basis', () => { if (!['unit', 'pack'].includes(quote.basis)) throw new Error('basis'); }]];
    for (const [field, check] of checks) {
      try { check(); } catch { return { scope: 'line', id: supplierId, item: item.id, field }; }
    }
    return null;
  }
  const lineField = { unit: 'unit', stock: 'available', stockNumber: 'available',
    confirm: quote.spec.trim() ? 'confirmed' : 'spec' }[issue.code];
  return lineField ? { scope: 'line', id: supplierId, item: item.id, field: lineField } : null;
}

export function quoteReview(state, result) {
  const basket = result.basketIssues.map(issue => ({ issue: { ...issue }, target: targetFor(issue, state) }));
  // Global basket issues are shown once, rather than once per supplier.
  const globalKeys = new Set(result.basketIssues.map(issue => JSON.stringify(issue)));
  const invalidQuantities = new Set(result.basketIssues.filter(issue => issue.code === 'quantity').map(issue => issue.itemId));
  const suppliers = result.offers.map(offer => ({
    id: offer.id, name: state.suppliers.find(supplier => supplier.id === offer.id)?.name || '', eligible: offer.eligible,
    entries: offer.issues.filter(issue => !globalKeys.has(JSON.stringify(issue)) &&
      !(issue.code === 'lineNumbers' && invalidQuantities.has(issue.itemId)))
      .map(issue => ({ issue: { ...issue }, target: targetFor(issue, state, offer.id) }))
  }));
  return { basket, suppliers, issueCount: basket.length + suppliers.reduce((count, supplier) => count + supplier.entries.length, 0) };
}

// Plain text is a local, manually reviewed checklist, never a sent message or a
// quotation/report format. No total is inferred for incomplete suppliers.
export function reviewText(state, result, lang = state.lang) {
  const t = (ru, en) => text(lang, ru, en), review = quoteReview(state, result);
  const inline = value => String(value).replace(/[\u0000-\u001f\u007f]/g, ' ');
  const lines = ['QuoteLens — ' + t('Проверка предложений', 'Quote review'), inline(state.title),
    `${t('Валюта корзины', 'Basket currency')}: ${state.currency}`,
    t('Ручной список проверки текущих данных. Ничего не отправлено поставщикам.', 'Manual checklist of current input. Nothing has been sent to suppliers.'),
    t('Это не заказ и не гарантия выгодности покупки. Неизвестные расходы не считаются нулём.', 'This is not an order or a guarantee of a good purchase. Unknown costs are not zero.'), ''];
  if (review.basket.length) {
    lines.push(t('Сначала проверьте общую корзину', 'Review the shared basket first'));
    for (const entry of review.basket) lines.push('[ ] ' + inline(issueMessage(entry.issue, state, lang)));
    lines.push('');
  }
  for (const supplier of review.suppliers) {
    lines.push(inline(supplier.name) || t('Поставщик без названия', 'Unnamed supplier'));
    lines.push(supplier.eligible ? t('Допущено к сравнению по текущим данным.', 'Eligible for comparison from current input.')
      : t('Вне сравнения. Частичные расходы не являются полным итогом.', 'Excluded. Partial costs are not a complete total.'));
    if (!supplier.eligible && !supplier.entries.length) lines.push(t('Сначала исправьте общую корзину выше.', 'Correct the shared basket above first.'));
    for (const entry of supplier.entries) lines.push('[ ] ' + inline(issueMessage(entry.issue, state, lang)));
    lines.push('');
  }
  if (!review.issueCount) lines.push(t('Блокирующих проверок нет. Это не подтверждает реальные цены, наличие или качество.', 'No blocking checks remain. This does not verify real prices, availability or quality.'));
  return lines.join('\n') + '\n';
}
