# Dotchin и Matchin — инспекция манипуляций

Проверена ветка `dev` от `f1e12af`, затем локальные исправления Dotchin. Эталон — [MANIPULATIONS.md](MANIPULATIONS.md) от 01.01.2027, функциональная версия `e9a423f`. Проверялись действующие жесты и границы интеграции по §§3–11. Статус — частичное подтверждение. Автономный Matchin в репозитории оставлен без изменений.

## 1. Реализовано и проверено

| Требование | Реализация | Проверка |
|---|---|---|
| §§3, 8. Диапазон, обособление, снятие пары | Dotchin/interface.js, dotchin.css | selection, cross-branch-selection, fraction-selection, unwrap-selection в Chromium. Проверки обновлены для самостоятельной пробной формулы, скрытых авторских скобок и сохранения диапазона. Убрано красное окрашивание выделения при наведении на удаление и снятие пары |
| §§4–6. Захват и алгебра | objectPlan, installObjectDrag, symmetricModel | object-drag — 44 случая, group-operand — 29, symmetric-manipulations — 122, 109 и 8 по группам из журнала |
| §5. Адрес корня | Editor.rootHorizontal | После ввода √x без явного пространственного адреса ← теперь входит в аргумент. ↑↑3 даёт root(x;3), Undo возвращает √x. Без ← ввод ↑2 сохраняет root(x)^2. Проверены root-boundaries и fraction-route-browser |
| §§6–8. Мини-поле и столбик | installSymmetricActions, installColumnMode, column-arithmetic.js | direct-actions и column-arithmetic в Chromium, включая короткое и длительное касание, цепочки, отказ ввода и отмену |
| §§9–11. Связь с Matchin | Matchin/index.html и временная пересборка pack.py | verify_manipulations.py проверяет оба направления на каждом крае дроби, неизменность до отпускания, размер истории, Undo/Redo, /0, /6, условия *x, сумму трёх чисел и отказ засчитать 2/3 в EQ001 |

## 2. Реализовано частично или без проверки

- Двойной ПКМ по скрытой границе. На параллельном прогоне для `(a+b)/c` и `c/(a+b)` вместо выделения `(a+b)` получен пустой диапазон. Исходная строка не изменилась. До этого и при повторе набор прошёл. Причина нестабильности не установлена.
- В 320 px геометрия после вставки в `√x`, `|x|`, `sin(√x)`, `a/b` отличается от первого кадра. Дополнительный замер после 250 и 600 мс дал одинаковые координаты. Тест также требует отсутствия логических скобок, хотя Editing_UI_TZ §5 предусматривает их появление. Для трёх примеров получено 1, 1 и 2 логических скобки. Другие ширины в этом наборе после первого отказа не выполнены.
- При вставке ^ после 2 в `log(2;x)^2` тест editing-ui после FOCUS ожидает x выше основания. Проверка не прошла. В отдельном снимке MathML есть две степени, x внутри верхнего регистра. Само дерево не подтверждает геометрию.
- Проверены отдельные события REPLACE, предварительный снимок и история. Универсальность маршрута EDIT, все типы реестра, отсутствие обходов мутации и полная эквивалентность произвольных выражений не установлены.

## 3. Не реализовано

В поставляемом Matchin/build/Matchin.html отсутствует новая точка захвата. Наведение на левый край черты в `a+b/c+d` не показывает .scope-dot, расширить числитель этим жестом нельзя. Проверка останавливается на первом крае. В текущих исходниках и отдельной пересборке дефект не воспроизводится.

В Dotchin при вводе x и ↑ тест caret-browser не находит элемент .math-caret.alternative и прерывается до проверки выхода через знак равенства. Восстановление вторичного следа требует сверки с текущим контрактом каретки.

## 4. Намеренные ограничения

Реестр, API, правила доказательства и текст спецификации не менялись. Новых заглушек нет. Испытания выполнялись локально, в Chromium 156, Node 24, Playwright JS 1.62.1 и Python 1.62.0. Физические устройства, другие движки и длительная история не проверены. Перебор всех сочетаний из §11 не исчерпан.

## 5. Испытания

Команды выполняются из Packages. Для браузерных наборов Dotchin задана переменная DOTCHIN_CHROMIUM=/usr/bin/chromium. В таблице приведён последний результат каждого сценария за инспекцию. После исправлений повторены затронутые маршруты и минимум §11. Остальные результаты относятся к исходному прогону. Повторные запуски не прибавлены к числу наборов.

| Команда | Результат |
|---|---|
| `node Dotchin/build.cjs --check` | PASS |
| `node Dotchin/tests/authored-mixed-projection.test.cjs` | PASS |
| `node Dotchin/tests/block-rebuild.test.cjs` | PASS |
| `node Dotchin/tests/block-routes.test.cjs` | PASS |
| `node Dotchin/tests/boundaries.test.cjs` | PASS |
| `node Dotchin/tests/caret-browser.cjs` | FAIL |
| `node Dotchin/tests/caret-core.test.cjs` | PASS |
| `node Dotchin/tests/caret-register.test.cjs` | PASS |
| `node Dotchin/tests/cascade.test.cjs` | PASS |
| `node Dotchin/tests/column-arithmetic-browser.cjs` | PASS |
| `node Dotchin/tests/column-arithmetic.test.cjs` | PASS |
| `node Dotchin/tests/compact-trigonometry.test.cjs` | PASS |
| `node Dotchin/tests/cross-branch-selection-browser.cjs` | PASS |
| `node Dotchin/tests/cross-branch-selection.test.cjs` | PASS |
| `node Dotchin/tests/direct-actions-browser.cjs` | PASS |
| `node Dotchin/tests/draft-rebuild.test.cjs` | PASS |
| `node Dotchin/tests/editing-ui-browser.cjs` | FAIL |
| `node Dotchin/tests/editing-ui.test.cjs` | PASS |
| `node Dotchin/tests/enclosure-browser.cjs` | PASS |
| `node Dotchin/tests/enclosure-metrics.test.cjs` | PASS |
| `node Dotchin/tests/fence-symbols.test.cjs` | PASS |
| `node Dotchin/tests/field-wrap-browser.cjs` | PASS |
| `node Dotchin/tests/fraction-boundary-input.test.cjs` | PASS |
| `node Dotchin/tests/fraction-construction.test.cjs` | PASS |
| `node Dotchin/tests/fraction-delete.test.cjs` | PASS |
| `node Dotchin/tests/fraction-draft-route.test.cjs` | PASS |
| `node Dotchin/tests/fraction-generated.test.cjs` | PASS |
| `node Dotchin/tests/fraction-local-tracks.test.cjs` | PASS |
| `node Dotchin/tests/fraction-precedence.test.cjs` | PASS |
| `node Dotchin/tests/fraction-prefix-association.test.cjs` | PASS |
| `node Dotchin/tests/fraction-route-browser.cjs` | PASS |
| `node Dotchin/tests/fraction-route.test.cjs` | PASS |
| `node Dotchin/tests/fraction-selection-browser.cjs` | PASS |
| `node Dotchin/tests/fraction-selection.test.cjs` | PASS |
| `node Dotchin/tests/fraction-shells.test.cjs` | PASS |
| `node Dotchin/tests/function-boundaries.test.cjs` | PASS |
| `node Dotchin/tests/function-tracks.test.cjs` | PASS |
| `node Dotchin/tests/group-operand-browser.cjs` | PASS |
| `node Dotchin/tests/group-operand.test.cjs` | PASS |
| `node Dotchin/tests/independent-drafts.test.cjs` | PASS |
| `node Dotchin/tests/index-isolation.test.cjs` | PASS |
| `node Dotchin/tests/input-browser.cjs` | PASS |
| `node Dotchin/tests/input-contract.test.cjs` | PASS |
| `node Dotchin/tests/interrupted-routes.test.cjs` | PASS |
| `node Dotchin/tests/logical-collections-browser.cjs` | PASS |
| `node Dotchin/tests/logical-collections.test.cjs` | PASS |
| `node Dotchin/tests/mixed-caret.test.cjs` | PASS |
| `node Dotchin/tests/mixed-fraction.test.cjs` | PASS |
| `node Dotchin/tests/mobile-register-browser.cjs` | FAIL |
| `node Dotchin/tests/multi-pair.test.cjs` | PASS |
| `node Dotchin/tests/multi-sign.test.cjs` | PASS |
| `node Dotchin/tests/object-drag.test.cjs` | PASS |
| `node Dotchin/tests/pair-routes.test.cjs` | PASS |
| `node Dotchin/tests/power-root-selection-browser.cjs` | PASS |
| `node Dotchin/tests/power-root-selection.test.cjs` | PASS |
| `node Dotchin/tests/preview.test.cjs` | PASS |
| `node Dotchin/tests/rebuild-cycle.test.cjs` | PASS |
| `node Dotchin/tests/register-delete.test.cjs` | PASS |
| `node Dotchin/tests/register-ownership.test.cjs` | PASS |
| `node Dotchin/tests/repeated-neighbor.test.cjs` | PASS |
| `node Dotchin/tests/root-boundaries.test.cjs` | PASS |
| `node Dotchin/tests/root-degree-exit.test.cjs` | PASS |
| `node Dotchin/tests/root-spatial.test.cjs` | PASS |
| `node Dotchin/tests/row-limits-browser.cjs` | PASS |
| `node Dotchin/tests/row-limits.test.cjs` | PASS |
| `node Dotchin/tests/selection-browser.cjs` | PASS |
| `node Dotchin/tests/selection-core.test.cjs` | PASS |
| `node Dotchin/tests/selection-ink.test.cjs` | PASS |
| `node Dotchin/tests/selection-logic.test.cjs` | PASS |
| `node Dotchin/tests/staged-routes.test.cjs` | PASS |
| `node Dotchin/tests/statement-boundaries.test.cjs` | PASS |
| `node Dotchin/tests/symmetric-manipulations-browser.cjs` | PASS |
| `node Dotchin/tests/symmetric-manipulations.test.cjs` | PASS |
| `node Dotchin/tests/unwrap-selection-browser.cjs` | PASS |
| `node Dotchin/tests/unwrap-selection.test.cjs` | PASS |

Минимум §11 — 10 PASS с проверкой сборки. Из 56 модульных и 18 браузерных наборов Dotchin прошли 56 и 15 соответственно. Для preview и rebuild-cycle первичный лимит 150 с оказался недостаточным, повтор без этого лимита учтён в таблице. Три оставшихся отказа воспроизведены и на чистом f1e12af.

### Контроль Matchin

В отдельной копии репозитория выполнена команда `python Matchin/pack.py Matchin/build/Matchin.html`. Наборы Python запускались из tests/matchin-reproducibility. Для воспроизведения нового сценария из корня нужна команда `python tests/matchin-reproducibility/verify_manipulations.py` с установленными Playwright и Chromium.

| Проверка | Статус | Свидетельство |
|---|---|---|
| verify_manipulations.py на исходной поставке | FAIL | index.html прошёл, build/Matchin.html без .scope-dot |
| verify_manipulations.py после временной пересборки | PASS | index.html и build/Matchin.html с итоговыми правками |
| node tests/integration.test.cjs | PASS | 3 проверки профиля и каталога |
| python verify_both_sides.py | PASS | 64 правила, 8 групп, панель и история в обеих версиях временной сборки |
| verify_history_ui.py и verify_lifecycle.py с настройками по умолчанию | FAIL | Не стартовала история root(8), при удалении задания отсутствовала видимая цель |
| Те же сценарии без вводного тура | PASS | В копиях тестов до загрузки выставлен matchin.tour.v1=1, для истории тайм-аут повышен с 10 до 45 с. Оба варианта страницы. Это отдельная проверка |
| node tests/offline-browser.cjs | BLOCKED | Chromium блокирует file:// с ERR_BLOCKED_BY_ADMINISTRATOR |
| Автономное содержимое в Chromium | PASS | В отдельной странице на каждый HTML с offline=true через setContent, без HTTP(S). У Matchin готовы справочники и 12 плиток. Запуск с диска этим не подтверждён |

## 6. Итог и следующий проверяемый шаг

Полный регрессионный прогон не прошёл. Изменения в Matchin не перенесены. Сначала нужно согласовать ожидаемый вторичный след каретки, проверить координаты незавершённой степени после анимации и разделить проверку стабильной геометрии и переходов на мобильной ширине. Затем повторить три отказавших набора, двойной ПКМ по скрытой границе и проверку истории с первым запуском. После успешного прогона пересобрать Matchin и повторить verify_manipulations.py на обоих входах.
