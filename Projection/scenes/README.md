# Projection scenes — integration checkpoint based on Scenes 13

Two hosts, one visual runtime. No duplicate formula catalogue: `Fis_data/physi_formulas.catalog.json` and the handbook's existing presentation/attention logic remain the sources of truth.

| Module | Responsibility |
|---|---|
| scene-data.mjs | Scenario IDs and model parameters (only fields consumed by models) |
| model.mjs, mesh.mjs | Time, mathematical/physical state and geometry; no DOM |
| visual-style.mjs | Semantic graph/scene colours and chart tokens |
| graphs.mjs, renderer.mjs, chart.mjs | Observable samples and two representations of the same state |
| player.mjs | Local lifecycle: canvas, chart, input, play/pause, detach cleanup |
| handbook-adapter.mjs | Reviewed law → illustrative scenario bindings, no canonical formulas or grade rules |
| ../etudes.html | Independent visual study host; no curriculum, formulas, feed weights, favorites or unit catalogue |

The matrix in the adapter binds only selected existing law IDs. Do not infer identity by matching symbols or names. A host must pass its resolved law ID, active form ID, eligibility and unit system. The adapter returns no scene for an unknown/hidden law, unsupported units, or missing form. The currently registered formula stays in the handbook; the example is not a proof or a replacement for the law's conditions. Host owns navigation and composition; the player never mutates the handbook.

To inspect the checkpoint, serve the repository root with `python -m http.server 8765`. Open:
- `/Projection/etudes.html` — isolated visual player, five mechanics families.
- `/Projection/index.html?ref=dev&scenes=1` — in eligible law posts, open "Интерактивная сцена (пример в СИ)". The opt-in flag keeps normal handbook behavior unchanged. In a branch, set ref to that branch to use its knowledge snapshot.

The integration loads the adapter for an eligible formula post and loads the player on expansion. The collapsed example has no canvas or animation loop. Closing, removal, tab hiding or loss of visibility pauses playback. The host can address scene selection, graph, scenario and time via a local player API. The video page is a visual player only, not a video encoder/exporter.

Color policy: a semantic quantity uses the color of its visual vector/measure/bar; the comparison series also have dashed lines and labels. For ballistics, trajectory-related observables follow the body color, forces and energies use quantity role colors. The former artificial lateral comparison lane is not exposed as a physical graph. The tangential direction for circular motion was corrected. Graphs do not reevaluate separate legacy sample strings. Graph selection focuses only the matching visual mode.

The original Scenes 13 HTML is the reference for interaction. This checkpoint does not replace its whole gesture-driven feed; it retains mechanics scenarios and camera/time/graph controls, with a simpler host. The triangle scene already exists in the handbook and is not copied into the mechanics package. Full gesture parity, touch/Safari verification, visual review, export/capture workflow and expanded law coverage remain gates before removing the flag. The old experimental parameters are local illustration parameters, not authoritative physical laws.

## Checks

`node --test tests/projection/scenes.test.cjs` — 69 scenario/observable combinations × 4 view modes × 4 time samples, mocked Canvas drawing (finite values), momentum and energy invariants, isolation and guarded adapter selection.

`PROJECTION_CHROMIUM=/path/to/chromium node tests/projection/scenes-browser.cjs` — browser suite covering mobile/desktop player and adapter lifecycle. Requires Playwright and a running server. Browser binary was missing in the implementation environment; this suite has not been executed successfully. The full existing handbook suite was not run. No claim of production readiness.
