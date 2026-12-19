# Fis_data — только данные

Скрипты вынесены в параллельную папку **`../Fis_runtime/`**.
Геометрическая онтология (сорты, конструкторы, операции) — в **`../Geo_style/`** (данные). Runtime геометрии — только `Fis_runtime/geo_compute.js`.

| Модуль | Файл | Роль |
|--------|------|------|
| FisUnits | `Fis_runtime/units.js` | алгебра, единицы, AST→display |
| Mechanics | `Fis_runtime/mechanics.js` | операторы, арность, векторные компоненты, индексы связности |
| FisPresentation | `Fis_runtime/presentation.js` | слоты, клики |
| Projection | `Fis_runtime/projection.js` | паспорта |
| FisPackage | `Fis_runtime/package.js` | фильтры, списки, handlers |
| ConstructLayout | `Fis_runtime/construct_layout.js` | раскладка конструкций в Frame |
| GeoCompute | `Fis_runtime/geo_compute.js` | кривые, sample, **Frame** (toScreen/fromScreen), law-graph |
| Geo ontology | `Geo_style/geo_core.json`, `geo_ops.json` | сорты Point/Vec2/Frame…, конструкторы, ops |

**Порядок подключения (projections.html):**
`units → mechanics → presentation → projection → package → geo_compute → construct_layout`

**Mechanics:** occurrence = quantity + role + operator/arity + indexes. Индексы не являются величинами: они адресуют occurrence по событию, принадлежности конструкции и координате.

**Frame (единая координатная логика):**
- Сорт `Frame` + `G0.frame` в `Geo_style/geo_core.json`.
- Runtime: `GeoCompute.createFrame` / `frameFromEnv` / `toScreen` / `fromScreen` / `setScale` / `setViewport`.
- `kind=environment` (E0) — провайдер Frame, не особый случай координат.
- ConstructLayout кладёт `layoutModel.frame`; `toSVG` рисует через `toScreen`.
- Масштаб = `scale_x` / `scale_y` (независимо).


### Каталог физических и геометрических формул, schema 1.4.0

`physi_formulas.catalog.json` остаётся декларативным источником. `normalization` описывает компактную запись: порядок компонентов восстанавливается из позиции (с 1); при `usage_id` величина берётся из `usages.json`, роль наследуется только при отсутствии локального `role`. Компоненты без `usage_id` сохраняют явные `ref_id` и `role`. `representation`, `symbol`, `line`, `instance`, `context_name`, условия не выводятся автоматически. Выражение хранится один раз; контекстная запись может указать прямую ссылку `expression_ref: "P047/source"` вместо `expression` (для варианта вместо `lines`). Цель ссылки — существующий закон с собственной строкой; цепочки, отсутствующие цели и одновременная локальная строка запрещены. Компоненты, условия, класс и ID не наследуются. `same_context: true` допускается только для варианта, ссылающегося на собственный source: Projection не повторяет его в списке других записей, но Matchin сохраняет адресуемость. Декодер читает старый 1.3.0. Отсутствующий `forms.default` (при наличии `forms`) означает `source`; отсутствующий `school_presentation` означает общий профиль из `normalization`.

Декодер `Fis_runtime/formula_catalog.cjs` восстанавливает прежний контракт компонентов; его идентичные встроенные копии сохраняют автономность Projection и Matchin. Версии 1.2 и более ранние передаются без изменений. Неизвестный `usage_id` или конфликт ссылки — ошибка, а не угадывание. Передача компактных данных напрямую исполнителям не допускается.

Регрессия: `node tests/projection/formula-catalog-normalization.test.cjs` (с `--compare-base` — полное сравнение с исходной ревизией миграции).

**Канонические формы.** Варианты, отличающиеся лишь алгебраическим выражением другой величины из той же связи, не регистрируются. Каноническая запись выбирается с учётом привычной школьной нотации. Самостоятельные контексты, разные наборы физических величин, знаковые соглашения, векторные/скалярные представления и конечные/мгновенные изменения могут оставаться отдельными формами. Ссылки на удалённые перестановки заменяются ссылками на каноническую форму. Вывод новой записи по искомой величине через механизм Matchin — отдельный следующий этап; текущий справочник не генерирует её и не подменяет условие применимости исходного закона условием деления при выводе. См. [отчёт о ревизии](FORMULA_CANONICAL_REVIEW.md).
