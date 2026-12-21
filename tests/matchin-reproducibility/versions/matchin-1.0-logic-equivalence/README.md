# Matchin 1.0 — двусторонняя эквивалентность

[Сравнительный отчёт](REPORT.md) · [Автономная сборка](build/Matchin-logic.html) · [Числовой этап](../matchin-1.0-inference-stage1/)

| Папка | Содержимое |
|---|---|
| `build/` | Автономный HTML, собранный из `Matchin/`. SHA-256 `a4da5c31a36f9c6a24506bb6fe86d7714193725adcec831798faebc7f566fd56` |
| `transformations/` | 79 алгебраических преобразований, проверка собственного правила, три профиля исключения, сводка, CSV, карта зависимостей |
| `inference/` | 61 логическое правило, 79 направлений, прямое применение и повторная проверка с исключением целевого ID |
| `membership/` | 26 восстановленных сценариев числового вывода |
| `equivalence/` | 28 сценариев, включая восемь обязательных пар, с отдельными трассами направлений |
| `comparison/` | Сопоставление с зафиксированным числовым этапом |

## Повторить запуск

Из корня репозитория, после установки Playwright и Chromium:

```bash
python -m pip install -r tests/matchin-reproducibility/requirements.txt
python -m playwright install chromium

set -eu
suite=tests/matchin-reproducibility
mkdir -p work/catalogs
cp math_data/transformations.catalog.json math_data/inference.catalog.json work/catalogs/
cp "$suite/catalogs/constraints.json" work/catalogs/
python Matchin/pack.py work/Matchin-logic.html
build_sha=$(sha256sum work/Matchin-logic.html | cut -d ' ' -f1)
dataset=9be60bea7e688585f1d3d0055421398136d7bf69

python "$suite/run.py" --build work/Matchin-logic.html --build-sha256 "$build_sha" \
  --catalogs work/catalogs --revision "$dataset" --out work/logic/transformations
python "$suite/run.py" --build work/Matchin-logic.html --build-sha256 "$build_sha" \
  --catalogs work/catalogs --revision "$dataset" --suite inference --out work/logic/inference
python "$suite/verify_membership.py" --out work/logic/membership/results.json
python "$suite/verify_equivalence.py" --out work/logic/equivalence/results.json
python "$suite/compare_equivalence.py" work/logic --out work/logic/comparison/results.json
```

Контрольный браузер — Chromium 156.0.8078.79. Тестовые каталоги загружаются из локальных файлов через штатный загрузчик браузерной сборки. `--revision` указывает ревизию их содержимого. При необходимости путь к Chromium можно передать флагом `--chromium`.

Проверить зафиксированные данные без повторного запуска браузера можно командой:

```bash
python tests/matchin-reproducibility/compare_equivalence.py \
  tests/matchin-reproducibility/versions/matchin-1.0-logic-equivalence \
  --out /tmp/matchin-equivalence-comparison.json
```
