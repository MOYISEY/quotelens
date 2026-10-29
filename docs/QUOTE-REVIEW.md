# Quote review

The comparison includes **What needs review** when current input blocks one or more quotes. It lists every currently detected blocker, grouped by supplier, instead of truncating the list to three. Shared basket problems appear once at the top. These quotes remain excluded; a checklist is not a complete total or a recommendation to buy.

Open a supplier group and choose **Review field** to move to the editor with focus on the relevant input. This action changes no value, confirmation or saved basket. Invalid line numbers focus the first invalid price, pack size, MOQ or price basis using the existing strict parsers. Correcting one value may expose another error. Identity/quality and cost confirmations remain manual. Minimum order failures never trigger an automatic top-up; currency/unit mismatches never trigger a conversion.

**Download review TXT** is available beside the list and in **Import & files**. It creates a deterministic plain-text checklist in the currently selected RU/EN language. It includes the basket title/currency, supplier names, current eligibility and checks, including unknown delivery and unconfirmed comparability. No message is sent, copied to an external service or uploaded. You can review the file and use it for your own manual follow-up.

TXT is a snapshot of the current input. It does not update after editing, is not a supplier quote, and cannot be imported as a backup. Use JSON for exact restoration. A checklist with no blockers means only that the current input passes the comparison rules; it does not verify actual prices, availability, quality or complete real-world terms. The export contains no invented total for an excluded supplier.

Opened and closed groups retain their chosen state through TXT downloads and RU/EN switches in the comparison. This is transient UI state, not a saved basket field. Leaving the comparison or reloading reconstructs the default group state.

In a read-only tab, field-navigation buttons are disabled and TXT export remains available. No new storage key, saved checklist state, backup version or permission is required. Failed saves remain visibly unsaved; the existing JSON export is still the recovery mechanism. TXT export does not clear dirty status.

## Implementation

`src/review.js` is a pure model over the existing `compare` result. It groups issues, resolves known field targets, supplies the shared RU/EN issue messages and formats local text. It does not calculate prices, select winners, write storage or send requests. The UI derives a fresh review from the current basket; no duplicate validation state is persisted. The existing BigInt calculator, CSV/JSON formats and single-writer controller remain responsible for calculation and durability.

The new module is in the explicit build/server allowlists and syntax check. There are no runtime dependencies. Unit checks cover blocker completeness, navigation targets, invalid numbers, unknown/zero, global deduplication, eligibility/ties, Unicode, immutability and JSON/CSV/storage roundtrips. Browser cases cover actual field focus, repeats/cancellation, file exports/imports/reload, 390px RU/EN, escaped text and a real second read-only tab.

## По-русски

В разделе «Что ещё проверить» собраны текущие причины исключения предложений. Общие ошибки корзины показаны один раз. Кнопка «Перейти к полю» открывает редактор и переводит фокус, ничего не исправляя и не подтверждая автоматически. После исправления одного поля может появиться следующая ошибка.

«Скачать проверку TXT» создаёт локальный список для ручного уточнения условий. Поставщикам ничего не отправляется. Это снимок текущих данных, не резервная копия и не подтверждение выгодности покупки. Для восстановления используйте JSON. Неизвестные расходы сохраняются неизвестными, а предложение остаётся вне сравнения до устранения причин. Вкладка только для чтения может скачать список, но не перейти к редактированию.

Раскрытые и закрытые группы сохраняют выбранное состояние при скачивании TXT и переключении RU/EN. Это временное состояние интерфейса: в корзину и резервную копию оно не записывается. После выхода из сравнения или перезагрузки используются исходные состояния групп.
