# Packages

[Справочник Projection](Projection/) и [задания Matchin](Matchin/) размещаются в одном дереве. Для проверки запустите из родительского каталога `python3 -m http.server 8767` и откройте `http://127.0.0.1:8767/Packages/Projection/`. Для Pages нужен корень ветки main с файлом .nojekyll.

## Класс и подбор

Общее состояние хранится на одном origin в `excraft.education-profile.v1`. Класс задаётся в меню C3. До первого выбора используется сохранённый класс Projection или «1 курс» (12). Сброс возвращает 12. При недоступном localStorage работают настройки текущей страницы. Файлы file:// и разные origin не синхронизируются. При уходе по кнопке справочника Matchin предупреждает о незавершённых решениях.

[Карта уровней](Matchin/GRADES.md) соответствует `grades_by_id` в Matchin/tasks.catalog.json. Единственный источник коэффициентов — `school` в Projection/content-policy.json. Изменения требуют пересборки. shared/class-weight.js применяет одну функцию к обеим выдачам. Задачи с нулевым весом исключаются, предыдущий выбор тем живёт до закрытия страницы. Уровень не ограничивает математический ввод.

## Данные

При HTTP-размещении с соседними папками текущие реестры запрашиваются относительно каталога приложения, с проверкой HTTP-кеша. Профиль не кеширует JSON. Автономный Matchin использует встроенный снимок. Projection включает сцены, но для JSON отдельно скачанному HTML нужен доступ к GitHub (main). Явный ?ref=dev или ?ref=SHA выбирает удалённые реестры для разработки. После неудачного обновления сохраняется предыдущий валидный снимок страницы.

Matchin сохраняет исторические контракты в editor-core.js. Для коэффициентов, старых формул, AST и ограничений используется 3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7. Во встроенном профиле единицы взяты из 79309f3ff2f428fddc550420adaf39e4cec0f18e, преобразования из e3a58c3da8042a8f6e285d67554adf77e4454c42, вывод из 9be60bea7e688585f1d3d0055421398136d7bf69. При сетевой загрузке заменяются школьные справочники, каталог формул, применимость и оба математических каталога. Снимки сравнения под tests/matchin-reproducibility нужны для воспроизведения регрессий, приложения их не запрашивают.

## Сборка и контроль

Из корня Packages с Node 24, Python 3 и Playwright для Node и Python выполните

```sh
python3 Matchin/pack.py Matchin/build/Matchin.html
node Projection/build.cjs
node Dotchin/build.cjs
node Projection/build.cjs --check
node Dotchin/build.cjs --check
node --test tests/integration.test.cjs tests/projection/*.test.cjs
node tests/integration-browser.cjs
python3 tests/matchin-reproducibility/verify_tasks.py --out /tmp/tasks.json
python3 tests/matchin-reproducibility/verify_async.py --out /tmp/proof.json
python3 tests/matchin-reproducibility/verify_editor_input.py --out /tmp/input.json
python3 tests/matchin-reproducibility/verify_tiles.py
python3 tests/matchin-reproducibility/education-flow/run.py . --out /tmp/flow.json
```

Браузерному тесту интеграции нужен сервер из первого абзаца. Альтернативный адрес задаётся в PACKAGES_URL с завершающим слешем. Путь Chromium задаётся в PROJECTION_CHROMIUM. Дополнительные проверки описаны в [Projection](Projection/CONTENT_REGISTRATION.md) и [Dotchin](Dotchin/README.md).
