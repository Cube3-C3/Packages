# Равенство треугольников

Прототип для одного поста поверх dev на c0ef04e (PR #42). Для проверки до слияния откройте Projection/index.html из ветки PR с параметром `?ref=projection/triangle-axes` и найдите «Равенство треугольников».

Горизонтальный свайп влево, стрелка вправо и горизонтальное колесо вперёд выбирают следующий признак. После TC009 открывается TC001. Свайп вверх, стрелка вниз и колесо вниз открывают следующий чертёж. Обратный жест возвращает предыдущий, до начального включительно. Работают также перетаскивание и Shift с колесом. Панель с локальными номерами остаётся на месте. На время открытия скрывается общая нижняя панель приложения.

Каждой вертикальной позиции соответствует 32-битный seed. Последовательность повторяется через 2³² шагов. Положение общее для всех признаков. В одной группе сохраняются координаты, в другой меняется тип фигуры. При закрытии последний чертёж становится миниатюрой. После перезагрузки документа начинается новая сессия.

Объекты сцены и givens определяют подсветку и формулы. Порядок вершин в scene.triangles и знак scene.relation определяют заключение. Вершины обеих фигур получают общую длину и отдельные жёсткие преобразования. Проверяются границы надписей, после восьми неудачных попыток используются координаты из каталога.

## Воспроизведение

Из корня репозитория с Node.js, Playwright и Chromium выполните

```sh
node tests/projection/triangle-congruence.test.cjs
PROJECTION_CHROMIUM=/usr/bin/chromium node tests/projection/navigation-browser.cjs --triangles
PROJECTION_CHROMIUM=/usr/bin/chromium node tests/projection/navigation-browser.cjs
node --test tests/projection/*.test.cjs
```

Без PROJECTION_CHROMIUM Playwright использует свой Chromium. Браузерный тест загружает HTML и JSON из рабочего дерева.

## Измерения

Для каждого типа проверены seed 0–9999. Разница соответствующих длин и углов меньше 10⁻⁸. Переходов на резерв и повторов соседних чертежей не обнаружено.

| Выбор | Цель, % | Получено, % |
|---|---|---|
| ABC / KLM / DEF | 40 / 30 / 30 | 40,01 / 29,89 / 30,10 |
| По часовой стрелке | 50 | 49,76 |
| Отражение | 25 | 25,22 |
| Максимальный угол <85° / >95° / 85–95° | 45 / 35 / 20 | 45,66 / 34,20 / 20,14 |
| Отношение катетов 1–1,2 / 1,2–1,6 / 1,6–2 | 30 / 45 / 25 | 30,78 / 43,96 / 25,26 |

Браузерные сценарии охватывают Chromium 390×844 с сенсорными событиями и 1024×844 с уменьшенным движением, переходы через девять плиток, диагональные жесты, мышь, клавиатуру, восстановление миниатюры и 200 последовательных переходов. После анимации внутри сцены остаётся один SVG. Сравнивается число обработчиков на сцене и её потомках.

## Ограничения

Сенсорный ввод эмулируется через протокол Chromium. Физические телефоны и Safari не проверялись. Серия событий колеса с паузами до 170 мс считается одним жестом.

В общей серии тестов Projection на исходной dev и в этой ветке прошли 18 из 21 файлов. Совпадают три сбоя — context-menu (в тестовом окружении отсутствует setSettings), physical-law-contexts (coverage), school-topic-contexts (subjects 5).


### Live morph (follow-up)
Vertical navigation interpolates intrinsic triangle shape and rigid placement in a persistent SVG (340 ms), with synchronized rolling vertex labels and mathematical notation. A reflection briefly fades the affected copy at the orientation switch to avoid a degenerate triangle. Horizontal navigation changes emphasis without moving vertices within the same family; changing families selects the correct geometry immediately. Reduced motion commits the target directly. Interruptions settle the previous target before advancing, and closing preserves the target configuration.

Notation follow-up: each occurrence of a vertex has a stable DOM token linked to the scene object ID. Equation rows, equality/angle signs and the conclusion remain in place while the old glyph rolls out and the new glyph rolls in. All occurrences and SVG labels share the same morph phase; headings update only on a criterion change. Same-name steps do not animate glyphs. The visible roll is centered within the 340 ms morph.

Fixed-width glyph cells keep equality and angle operators stationary even when different fonts give A/K/D different advance widths. Isolated Chromium verification at 390 px confirmed shared glyph opacity/translation, stable DOM identity, and zero operator position shift for ABC → KLM → DEF → ABC. The complete app Playwright suite has not been run in this environment.
