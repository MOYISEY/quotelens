# Conditional delivery threshold

When a quote's delivery field is **empty**, its comparison card can show a conditional delivery threshold. This answers a narrow question: *if the entered goods, discount and other fees stay fixed, how much delivery would make this quote equal to a complete quote?* It does not predict delivery, verify unentered costs or make an incomplete quote eligible.

The existing cost explanation compares two complete totals. This feature instead studies a single missing delivery amount against a named complete benchmark. It does not claim uniqueness, proven demand or a guaranteed good purchase.

This is not a supplier's free-shipping threshold or an automatic delivery/discount tier. To try an existing public synthetic example, restore `examples/reference-20-units.json` and clear Supplier C's delivery field. Whole packs cost368,000 versus A's complete380,000, so hypothetical delivery12,000 ties; C's real total remains unknown.

## Exact arithmetic

```text
base = already_rounded_goods - already_rounded_discount + entered_fees
conditional_total(x) = base + x
T = complete_benchmark_total - base
```

`x` remains unknown. Neither the basket nor its calculation gets an assumed shipping value or complete total. All amounts above are integer minor units from the existing BigInt calculator, after whole-pack/MOQ purchasing and line/discount half-up rounding. No approximate per-unit price, floating-point subtraction or currency conversion is used.

- `T > 0`: delivery below `T` is conditionally cheaper, exactly `T` ties, above it costs more. Since supported currencies have two decimal places, the last strictly cheaper valid amount is `T - 0.01`.
- `T = 0`: only hypothetical free delivery ties; no nonnegative delivery can make the total lower.
- `T < 0`: even hypothetical zero delivery leaves the entered base higher. There is no suggested negative delivery or cheaper range.
- Delivery input is limited to100,000,000 currency units. If the mathematical tie exceeds that limit, the UI says it is outside the input domain and describes only the valid0–100,000,000 range. A tie exactly at the cap remains representable.

Example: complete North totals360, while the entered candidate goods/fees after discount total268 without delivery. `T = 360 - 268 = 92`. Delivery91.99 would give359.99,92 would tie at360, and92.01 would give360.01. Until a real delivery amount is entered, the actual quote still has unknown shipping/total and stays excluded.

## Preconditions and explicit assumptions

The candidate must have a valid full basket, valid price/pack/MOQ values, matching currency/units, manually confirmed product/quality, sufficient known stock if specified, and met order minimums. All numeric terms except delivery must be valid and entered. Another missing fee, discount, minimum, line, price, comparability confirmation or incompatible unit/currency prevents a numeric threshold. Nonempty invalid delivery is an error rather than an unknown variable; explicit0 is a known value and needs no unknown-delivery scenario.

Cost-completeness confirmation remains a separate requirement for actual ranking. If it is unchecked but the entered numeric amounts and product checks permit this algebra, the UI explicitly warns that completeness of other costs is unconfirmed and unentered costs are not included. This is only a scenario for the **entered** amounts, not an assertion that delivery is the sole remaining real-world uncertainty. It never supplies a made-up amount for an unentered fee, confirms terms, or removes an exclusion. Even entering delivery0 does not make an otherwise unconfirmed quote eligible.

The benchmark must be an **eligible complete quote**, never a partial known subtotal. With several complete quotes the smallest full total is used, naming all tied benchmarks. With just one, the UI calls it the **only complete quote**; the normal basket comparison still requires two eligible offers and shows no winner. With none, no numeric threshold is available. Several delivery-unknown quotes each have their own scenario against complete input; they are not compared or ranked against each other.

No guarantee about actual prices, availability, quality, unidentified fees or future supplier terms is added. Conditional or volume-dependent charges must already be entered for the calculated order. If those terms change, the threshold must be recalculated.

## Existing data and exports

This is a read-only view derived from the current input/result. There is no new saved field, storage key, backup version, network request or account. JSON/CSV formats and existing exports are unchanged; they continue to preserve unknown delivery and `null` total rather than exporting an assumed amount. The conditional threshold itself is currently UI-only. Restoring the original backup rederives it; CSV import resets trust and may therefore block it until the user reviews product/quality again.

`src/threshold.js` owns this pure derivation; `src/app.js` renders it. The calculator, IO, writer and existing decomposition remain unchanged. The explicit build/server allowlists include the new module. The same state snapshot and its `compare` result must be passed together.

## По-русски

Пустая доставка может показать условный порог: `T = итог полного ориентира − (товары − скидка + заданные сборы)`. Например,360 −268 =92: при91,99 итог условно ниже, при92 равен, при92,01 выше. Фактическая доставка остаётся неизвестной; предложение не становится победителем или допущенным к сравнению.

При нулевом пороге бесплатная доставка даёт лишь равенство. При отрицательном даже условный ноль не делает сумму ниже. Порог за лимитом поля показан отдельно. Дополнительные незаполненные числа, несопоставимые товары/единицы/валюты и невыполненные условия блокируют расчёт. Неподтверждённая полнота остальных расходов отмечается явным предупреждением: сценарий относится только к введённым суммам и не учитывает неуказанные расходы. Ориентир берётся только из полных предложений; одно полное — лишь ориентир, не победитель корзины.

Порог не записывается в файлы расчёта: JSON/CSV сохраняют исходные неизвестные значения. После восстановления данных сценарий рассчитывается заново. Это инструмент оценки условий, не обещание выгодной покупки.
