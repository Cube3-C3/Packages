# Matchin 1.0 — повторный прогон после рефакторинга исполнителей

[Отчёт](REPORT.md) · [Автономная сборка](build/Matchin-executors.html) · [Исходники](../../../../Matchin/) · [Предыдущий прогон](../matchin-1.0-logic-equivalence/)

| Папка | Содержимое |
|---|---|
| `build/` | Автономный HTML. SHA-256 `96b3e452b154c1243cc707b4cbe6d19205cbc4a865b811ada68449ecf6b53c41` |
| `transformations/` | 79 правил, штатное исполнение, три профиля исключения, сводка, CSV, карта зависимостей |
| `inference/` | 61 правило, 79 направлений, прямое применение и повторная проверка с исключением целевого ID |
| `membership/` | 26 сценариев числового вывода и степеней |
| `equivalence/` | 28 сценариев эквивалентности с трассами направлений |
| `comparison/` | Сопоставление сценариев и трасс с предыдущей версией, проверки запуска в браузере |

## Повторить запуск

Выполните из корня репозитория после установки Playwright и Chromium.

```bash
python -m pip install -r tests/matchin-reproducibility/requirements.txt
python -m playwright install chromium

set -eu
suite=tests/matchin-reproducibility
run=work/matchin-executors
mkdir -p "$run/catalogs"
cp math_data/{transformations,inference}.catalog.json "$run/catalogs/"
cp "$suite/catalogs/constraints.json" "$run/catalogs/"
python Matchin/pack.py "$run/Matchin-executors.html"
build_sha=$(sha256sum "$run/Matchin-executors.html" | cut -d ' ' -f1)
catalogue_revision=fff49abf146a34a583fdb3febe87d80d41071807

python "$suite/run.py" --build "$run/Matchin-executors.html" --build-sha256 "$build_sha" \
  --catalogs "$run/catalogs" --revision "$catalogue_revision" --out "$run/transformations"
python "$suite/run.py" --build "$run/Matchin-executors.html" --build-sha256 "$build_sha" \
  --catalogs "$run/catalogs" --revision "$catalogue_revision" --suite inference --out "$run/inference"
python "$suite/verify_membership.py" --out "$run/membership/results.json"
python "$suite/verify_equivalence.py" --out "$run/equivalence/results.json"
python "$suite/verify_refactor.py" "$run" --out "$run/comparison/results.json"
```

Сценарии принадлежности и эквивалентности запускаются на исходниках из `Matchin/`. Контур каталогов использует автономный HTML и локальные файлы каталога. `--revision` фиксирует ревизию содержимого текущих каталогов, которые совпадают по SHA-256 с предыдущим запуском. При необходимости передайте путь к Chromium флагом `--chromium`.

Замороженные результаты сравниваются без браузера.

```bash
python tests/matchin-reproducibility/verify_refactor.py \
  tests/matchin-reproducibility/versions/matchin-1.0-executors-refactor \
  --out /tmp/matchin-executors-comparison.json
```
