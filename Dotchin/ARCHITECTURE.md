# Dotchin · карта точечных правок

Начинай с одной строки таблицы и одного теста. Пути исходников даны от `Dotchin/src/`, имена тестов от `Dotchin/tests/`. Если поведение верно до передачи результата соседнему слою, переходи к следующему файлу.

| Симптом | Где искать | Тест |
|---|---|---|
| IME, вставка, Backspace с клавиатуры | `edit/input.inc`, `edit/native.js` | `input-browser.cjs` |
| Событие, диапазон удаления, выбор ветки | `edit/dispatch.inc` → `edit/replace.inc` | `input-contract.test.cjs` |
| Удаление в дроби, ввод в регистр | `edit/fraction.inc`, `edit/spatial.inc` | `fraction-delete.test.cjs`, `register-delete.test.cjs` |
| Смена фокуса завершает черновик, отмена | `edit/focus.inc`, `edit/history.inc` | `independent-drafts.test.cjs` |
| Допустимость выделения и оболочки | `manipulation/selection.inc` → `edit/wrap.inc` | `group-operand.test.cjs` |
| Перенос объекта, сокращение, парное действие | `manipulation/object.js`, `manipulation/symmetric.js` | `object-drag.test.cjs`, `symmetric-manipulations.test.cjs` |
| Владение символом, диапазон блока | `address/projection.inc`, `address/boundaries.js` | `boundaries.test.cjs` |
| Строка дроби, корень, верхний и нижний регистры | `address/fraction.inc`, `address/root.inc`, `address/profiles.js` | `fraction-route.test.cjs`, `root-spatial.test.cjs` |
| Клик попал в соседнюю строку | `geometry/measure.js` → `geometry/hit.js` → `geometry/caret.js` | `fraction-route-browser.cjs` |
| Зона захвата, край дроби, смещение при переносе | `geometry/pick.inc`, `geometry/edge.inc`, `geometry/contact.js` | `direct-actions-browser.cjs` |
| Предпросмотр или подтверждение жеста | `ui/drag.inc`, `ui/symmetric.js` | `symmetric-manipulations-browser.cjs` |

## Контракты

- **Правка.** Адаптер ввода передаёт событие через `field.act`. В ядре `Editor.dispatch` выбирает операцию. Изменения текста проходят через `replace` с проверкой структуры. Перемещения с разворачиванием дроби находятся в `edit/move-division.inc`. Реестр, правила блоков и сборщик живут в `core/`.
- **Манипуляция.** План строится по снимку `view`, дереву и диапазонам. Проверяй принадлежность токена и тип блока. Для переноса авторского текста используй `Editor.rangeText`. Пробная операция выполняется на отдельном редакторе. Подтверждение передаёт событие редактору поля.
- **Адрес.** `map` связывает UTF-16 диапазон `[start,end)` с `id, owner, role, ancestors`. `ranges` индексирует узлы по ID. Одно смещение допускает разные места. Сохраняй дорожку и контекст границы, после правки сверяй ID с новой проекцией.
- **Геометрия.** `measure` строит места по текущей разметке. `hit` возвращает `{position,place}`, а `pinOf` сохраняет ключи контактов. Для жеста `pick` связывает экранный объект с токеном исходной проекции. Измерение не должно менять текст.

## Сборка и короткая проверка

Команды из корня репозитория. При ошибке в собранном файле найди исходную строку первой командой.

```sh
node Dotchin/locate.cjs editor-core.js:4107
node Dotchin/build.cjs
node Dotchin/build.cjs --check
node Dotchin/tests/source-layers.test.cjs
node Dotchin/tests/object-drag.test.cjs
```

Замени последний тест по таблице. Для браузера нужен Playwright с Chromium. Полный цикл описан в [README](README.md#проверка-и-автономная-сборка).

Порядок частей задаёт `src/bundles.json`. Файлы `.inc` содержат фрагменты классов и замыканий. У них общая область видимости внутри соответствующей сборки. Завершай каждый файл переводом строки. В коммит включай изменённые исходники и пересобранные результаты. Для ревью достаточно `git diff -- Dotchin/src Dotchin/tests`.

`editor-core.js`, `interface.js` и `build/Dotchin.html` генерируются. Не загружай их в контекст для обычной правки. `column-arithmetic.js` и `dotchin.css` остаются самостоятельными исходниками. Исторический `build/Dotchin-Preview.html` собирается отдельно.

## Передача в Matchin

`Matchin/index.html` напрямую читает оба JS-файла, арифметику столбиком и CSS из Dotchin. Пересборка сразу влияет на эту страницу. Для проверки единого файла выполни `python3 Matchin/pack.py /tmp/Matchin.html`. Проверь кандидат командой `node Dotchin/tests/packed-smoke.cjs /tmp/Matchin.html`. После успешных испытаний выпуск создаётся командой `python3 Matchin/pack.py Matchin/build/Matchin.html`. Проверяй отдельно запуск, ввод, задачи и историю в Matchin.
