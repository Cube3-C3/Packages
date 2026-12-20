# Сборка Projection

[Быстрый вход по задаче и тестам](AGENTS.md)

Из корня Packages выполните `node Projection/build.cjs`. Сборка требует только Node.js и создаёт `Projection/index.html` с нуля. Команда `node Projection/build.cjs --check` сравнивает результат с файлом в репозитории без записи. Существующая команда `node Projection/build-scenes.cjs` запускает ту же сборку.

Редактируйте исходники в [src](src) и [scenes](scenes). Включайте в коммит и обновлённый HTML. Порядок вставки определяет [шаблон](src/index.template.html). Фрагменты внутри одного блока script разделяют лексическую область видимости. Так сохраняются порядок инициализации и доступ к приватным функциям без загрузчика модулей в браузере.

## Где менять поведение

| Задача | Исходники |
| --- | --- |
| Загрузка и проверка реестров | [data.js](src/data.js), [validation.js](src/validation.js) |
| Построение снимка и обратных связей | [snapshot.js](src/snapshot.js), [indexes.js](src/indexes.js) |
| Класс, предметы, темы и поиск | [context.js](src/context.js), [selection.js](src/selection.js) |
| Группировка постов, порядок и подборки | [compose-feed.js](src/compose-feed.js), [composition.js](src/composition.js), [circuit-pairs.js](src/circuit-pairs.js) |
| Отрисовка и общие действия | [feed.js](src/feed.js), [cards.js](src/cards.js), [post-tools.js](src/post-tools.js) |
| Специализированные посты | [post-views.js](src/post-views.js), [wheel.js](src/wheel.js), [circuit.js](src/circuit.js), [geometry.js](src/geometry.js), [studies.js](src/studies.js) |
| Настройки и избранное | [state.js](src/state.js), [controls.js](src/controls.js) |
| История, фокус и прокрутка | [history.js](src/history.js), [navigation.js](src/navigation.js) |

Функция `loadKnowledge` готовит данные и индексы до вызова `installKnowledge`. При ошибке загрузки или проверки текущий снимок остаётся доступен. Перед вызовом `composeFeed` интерфейс переносит строку поиска в фильтр. Отбор и группировку можно проверить без браузера командой `node --test tests/projection/layers.test.cjs`.

## Запуск

Для локальной проверки запустите `python3 -m http.server 8765 --bind 127.0.0.1` из корня Packages и откройте `http://127.0.0.1:8765/Projection/index.html?local`. Отдельный скачанный HTML содержит код, стили, сцены и постеры. Для загрузки JSON ему нужен доступ к GitHub. Режимы публикации и полный набор команд приведены в [руководстве](CONTENT_REGISTRATION.md#проверка-перед-публикацией).

## Поиск и смена контекста

Кнопка «Поиск» открывает поле над лентой тем. Ввод показывает текстовые совпадения в текущем контексте. Выберите строку или нажмите Enter для перехода к первому результату. Стрелки перемещают фокус, Escape закрывает выдачу. Кнопка «В ленте» применяет запрос к карточкам. Чтобы снять фильтр, нажмите на строку с запросом над лентой.

При смене предмета или класса через C3 и при выборе темы лента возвращается к началу. Переключения с интервалом до 80 мс объединяются. [Замеры до и после изменений](PERFORMANCE.md).
