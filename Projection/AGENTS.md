# Projection · быстрый вход

Команды выполняй из корня Packages. Начни с одной строки таблицы и соответствующего теста в `tests/projection/`. Файлы в таблице указаны относительно `Projection/src/`, расширение `.js` опущено.

| Задача | Где искать | Первый тест |
|---|---|---|
| Обновление и целостность данных | refresh → snapshot → data, validation, indexes | layers.test.cjs |
| Поиск и переходы | search, selection | search-browser.cjs |
| Уровни 5–12 и скалярный вид | state, forms, controls, ../content-policy.json | education-browser.cjs, layers.test.cjs |
| Класс, темы и фильтры | controls → context-update, context | quantity-role-contexts.test.cjs |
| Группировка и порядок карточек | compose-feed → composition, circuit-pairs | layers.test.cjs |
| Отрисовка и подгрузка | feed → cards, post-views, post-tools | feed-pagination.test.cjs |
| Формулы и связи величин | forms, presentation, relations, quantity-selector | component-navigation.test.cjs |
| Жесты и специальные посты | wheel, circuit, geometry, studies | both-sides-wheel.test.cjs, circuit-comparison.test.cjs, triangle-congruence.test.cjs, etudes-shelf.test.cjs |
| Фокус, история, избранное | navigation, history, state | navigation-browser.cjs |

## Как читать точечно

- Ищи определение по имени. Например, `git grep -n -F 'function composeFeed(' -- Projection/src | cut -c1-160`. Затем открой нужный диапазон строк.
- `Projection/index.html` — результат сборки со встроенными сценами и постерами. Для разметки и порядка склейки открывай `src/index.template.html`, для стилей — `src/projection.css`. Изменения смотри через `git diff HEAD -- Projection/src Projection/scenes tests/projection`.
- Для регистрации контента см. [CONTENT_REGISTRATION.md](CONTENT_REGISTRATION.md), для моделей — [scenes/README.md](scenes/README.md). Большие каталоги JSON и `matchin.js` читай по конкретному ID или символу.

## Что сохранить

Фрагменты одного script делят область видимости. Проверь порядок инициализации при переносе функций. Некоторые тесты находят код по текстовым границам в собранном HTML.

`loadKnowledge` готовит и проверяет снимок до `installKnowledge`. При ошибке сохраняй предыдущий снимок. Черновик поиска обновляет только текстовые результаты. В `filter.search` хранится явно применённый запрос. Отбор и `composeFeed` должны работать без DOM.

## После правки исходников или сцен

```sh
node Projection/build.cjs
node Projection/build.cjs --check
node --test tests/projection/layers.test.cjs
```

Включи пересобранный HTML в коммит. Запусти профильный тест из таблицы. Перед слиянием см. [полную проверку Node и Chromium](CONTENT_REGISTRATION.md#проверка-перед-публикацией).
