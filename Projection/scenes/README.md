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
- `/Projection/index.html?ref=dev` — Études appear in the horizontal shelf by default, after the first two ordinary posts. In eligible law posts, open "Интерактивная сцена (пример в СИ)". No feature flag is required. In a branch, set ref to that branch to use its knowledge snapshot.

The integration loads the adapter for an eligible formula post and loads the player on expansion. The collapsed example has no canvas or animation loop. Closing, removal, tab hiding or loss of visibility pauses playback. The host can address scene selection, graph, scenario and time via a local player API. The video page is a visual player only, not a video encoder/exporter.

Color policy: a semantic quantity uses the color of its visual vector/measure/bar; the comparison series also have dashed lines and labels. For ballistics, trajectory-related observables follow the body color, forces and energies use quantity role colors. The former artificial lateral comparison lane is not exposed as a physical graph. The tangential direction for circular motion was corrected. Graphs do not reevaluate separate legacy sample strings. Graph selection focuses only the matching visual mode.

The original Scenes 13 HTML is the reference for interaction. This checkpoint does not replace its whole gesture-driven feed; it retains mechanics scenarios and camera/time/graph controls, with a simpler host. The triangle scene already exists in the handbook and is not copied into the mechanics package. Full gesture parity, touch/Safari verification, visual review, export/capture workflow and expanded law coverage remain follow-up work. The old experimental parameters are local illustration parameters, not authoritative physical laws.

## Stage 1 • Issue #49 (historical checkpoint)

Keep `?scenes=1` during validation. No changes to the knowledge corpus or policy file. The handbook loads the lightweight feed module separately from the models and the player. A failed module import leaves the ordinary feed available.

### Contract v1

| Zone | Input and identity | Resolution |
|---|---|---|
| A | `studies.mjs`, key `etudes:<sceneId>` | The handbook adds physics rows before matches, compare, grouping, relevance and pagination. Search covers both titles, topic names and visible linked law titles. The type filter also offers Études. |
| B | `sceneId`, scenario (`phenomenon`), `contextId` | Group model observables by their visual mode. The player selects a valid group. |
| C | B plus `functionId` | The graph ID selects the observable within that group. The player rebuilds the chart and visual mode at the same model time. |
| D | C plus `lawId`, `formId` | Join reviewed scenario and graph IDs in handbook-adapter.mjs to the current law index. Render the first compatible registered form in availableForms order using the handbook renderer and open its native post. |

The handbook uses content-policy.json through gradeVisible, schoolTopicMatches, availableForms, feedPriority, relevanceWeight and weightedSequence. A linked study inherits the best priority and maximum weight of its eligible laws. It disappears when none remain. Rotation and inertia use the existing unclassified fallback and topic gates. In relevance mode groups and functions inherit the maximum eligible link weight, with the same unclassified fallback. Otherwise B–D preserve declared order. Recompute on scenario change, keep a valid selection, otherwise choose the first ranked item. An empty D shows a message. The SI-only feed is unavailable in CGS. Labels in the handbook are bilingual. The underlying scene controls and graph captions still use Russian.

### Attention and input

- Static WebP posters come from previewScene and drawScene at 1.55 s. Only the active preview imports preview.mjs and owns a canvas and frame loop. Desktop hover and keyboard focus are local. On coarse pointers the closest eligible center wins after 110 ms of scroll quiet, with 48 px hysteresis. The current preview stops immediately when visibility drops below 45%.
- The separate play button overrides autoplay. Manual pause persists per scene for the page session until explicit play. Reduced motion requires explicit play. Opening a post stops the preview. Returning to the same mobile target holds the poster until attention moves or the user presses play. No feed gestures are captured.
- In the post and standalone, tap the canvas to toggle playback. Hold 320 ms for one-fifth speed, drag to rotate, use two pointers to pan and pinch. Release exits camera control. Choose a view to reset the camera. Use selectors for scenario and graph, standalone arrows or feed navigation to change scene. Following a formula and returning restores time, scenario, shape and graph paused. Camera offsets reset.
- To extend the slice, register the scenario in scene-data and model, add an observable and sampler in graphs, match its color and comparison styling in visual-style and renderer, and include a bilingual context label. Add a studies row with existing domains and a poster rendered at 270 × 480 CSS px, DPR 2, using previewScene. For a reviewed law add the P-ID, scenario and graph IDs to bindings, and compatible non-source forms to reviewedForms. Verify source compatibility and the actual catalogue forms first. Never infer a law from a symbol.

### Reproduce

From the repository root with Node, Playwright and Chromium available, run the server in a separate terminal.

```sh
python -m http.server 8765
```

```sh
export PROJECTION_CHROMIUM=/usr/bin/chromium
node --test tests/projection/*.test.cjs
node tests/projection/navigation-browser.cjs
node tests/projection/scenes-browser.cjs
node tests/projection/etudes-browser.cjs
```

The browser tests use the checkout for the handbook JSON requests. For manual review open http://localhost:8765/Projection/index.html?ref=projection/etudes-feed-49&scenes=1 with GitHub access. Select all grades and SI. Search for «Механика» for a mixed feed or «Этюд» for all five. Hover or center «Баллистика», pause, open the poster, select «Без сопротивления», «Энергия» and E(t). Open the conservation law and go back. Switch to the medium or repeat with grade 7 and check that P064 is absent. Compare http://localhost:8765/Projection/etudes.html?scene=ballistics.

Chromium checks at 390 × 844 and 1024 × 844 cover the 69 standalone scenario/graph combinations per size, navigation, mixed search, attention, pause, simulated document visibility, reduced motion, nested history, favorites, SI/CGS gating and profile changes. The feed test counts pending scene frame callbacks, player observers and abortable listeners. It injects broken imports separately from normal console checks.

Baseline at 5537751 had 22 passing and four failing Node tests. Stage 1 has 24 passing and the same four failures. The peak observed scene loop count was one at both viewport sizes and zero after teardown. The existing failures were component-navigation (unvector extraction), context-menu (missing setSettings fixture), physical-law-contexts (coverage) and school-topic-contexts (subjects 5).

Stage 2 and release checks include additional reviewed bindings, relevance calibration, physical device pinch and scroll arbitration, Safari, actual background suspension, complete translation, long-session memory profiling and visual comparison to Scenes 13. No parity claim for gestures, SI conversion to CGS or video export.


## Stage 2 • Default shelf, downloaded HTML, and shared class presentation

- A single downloaded handbook HTML works directly on file://. Run `node Projection/build-scenes.cjs` after edits to any canonical scene module or poster. The generated script contains the same lazy module factories and exact poster bytes; it requires no additional local files, server, CDN, or module fetch. Knowledge JSON still loads from GitHub as before. Standalone Études continues to load the original ES modules. `node Projection/build-scenes.cjs --check` guards reproducibility.
- No query flag is needed. A horizontal shelf follows the first two ordinary knowledge posts (or the final post in a shorter result). Search, favorites, type, topic, class, and relevance use the same host state; the shelf is counted separately from the paginated post queue. SI-only eligibility is retained. The failure state is explicit if the module cannot load.
- Mobile attention scores the clipped horizontal viewport as well as vertical visibility; the host starts a single preview after scroll quiet. Desktop retains hover, focus and manual play. Both shelves use native scrolling, keyboard navigation and mouse drag.
- In an étude post, choose a linked observable initially when available. Resolve each relevant law through the exact current class's `activeForm`. If that form is not reviewed for the scene/scenario/graph, omit the link instead of falling back to an alternate. The description, title and formula use the host's `presentationText` and `renderFormula`; clicking opens the native law post with the same form. Runtime/registries remain separate.
- Automated Node validation: `node --test tests/projection/*.test.cjs` — 33/33. Added isolated tests for shelf placement, counts, scroll preservation and class/form dispatch. The updated Playwright tests open the ordinary URL, check the shelf, horizontal attention, class-specific formula equality, and the original scenario/visibility/navigation guards. Chromium executable was unavailable in the implementation environment, so these updated browser tests were not run successfully. Safari, touch-device, visual parity, and browser validation remain open.

Manual check: download `Projection/index.html` alone and open it directly (or serve the repository via HTTP); no query is needed, select SI, all grades, and look after the first two posts. Search «Этюд» to isolate the shelf. In Ballistics select Forces / Fg: grade 7 uses the source scalar form, grade 9 the canonical vector form. The law link must open the identical registered form. Select Energy / E(t) and switch the scenario to medium: P064 must be absent.

## 1.0.23 • Vertical Études viewer

The horizontal shelf supplies the complete filtered order. Opening a tile creates a viewer session inside one handbook history entry. Changing scenes replaces that entry and disconnects the old player before the next clock starts. The original shelf remains mounted. A linked formula pushes a child entry. Back from the formula restores the scene paused, and the arrow left of the scene title returns to the shelf.

- `portrait.mjs` and `portrait-style.mjs` adapt the Scenes 13 frame, playlist, camera rail, graph drawer and timeline. The embedded handbook and standalone player share model, renderer, graph series and chart code.
- `router.mjs` adapts the prototype's gesture ownership, temporary time dilation and immediate return after manual pause. Tap for playback, hold to capture the camera, drag to orbit, pinch or Shift-drag to pan. Tap the cube to exit or swipe it vertically to switch scenes. Outside camera mode, swipe the canvas or formula summary vertically. Desktop also supports wheel, arrows and the title menu.
- Choose highlights, tap a formula summary to expand the description, or open ƒ(x) to select a graph. The selected graph's links come first. The handbook renders registered class forms inside the description, omitting unavailable links. The prototype's formula strings and registry are excluded.
- Rebuild with `node Projection/build-scenes.cjs`. For browser checks use the commands above with PROJECTION_CHROMIUM pointing to a Chromium build supporting file URLs. The downloaded-file test copies just index.html to a temporary directory, supplies the twelve JSON responses from the checkout, checks vertical navigation and asserts zero external scene or poster requests. In normal use the handbook still fetches its data from GitHub.

## 1.0.24 • Triangle congruence series

The handbook derives one shelf entry from the registered triangle-congruence post. Eligible geometry members supply its maximum relevance weight and best feed priority. The existing study queue ranks and filters it together with mechanics. The three sections retain catalogue order. Each thumbnail uses the same fixed scene coordinates and givens as the main SVG. No generated configurations or additional formula records are involved.

Swipe vertically between studies and horizontally between sections. Select a thumbnail for the criterion, premises and conclusion. Arrow keys and wheel gestures use the handbook's scene navigation. Run `node tests/projection/triangle-series-browser.cjs` with PROJECTION_CHROMIUM set to a Chromium executable supporting file URLs.

## 1.0.25 • Continuous paging and criterion variants

Dragging a scene brings the adjacent study into the viewport along the same axis. The adjacent page is inert with playback disabled until release. A short or cancelled gesture returns to the current page. Scrolling inside the formula drawer belongs to the drawer. Select a formula to focus its observable, or use the separate chevron to open its registered post. Display names are capped at 25 characters and the link retains the full accessible name.

Triangle sections share the same drag and release logic on the horizontal axis. A thumbnail previews the givens that the next tap will apply. Both fixed triangles use the same vertex permutation, preserving right angles and dropping duplicate sets of givens. No additional rules or configurations are stored.

## 1.0.26 • Mechanics studies

[Coverage matrix](COVERAGE.md) lists the scenario, highlight, function or measurement, reviewed law forms and object limits. Regenerate it with `WRITE_SCENE_MATRIX=1 node --test tests/projection/mechanics-content.test.cjs`. The normal test checks it against the scene and handbook registries.

- Flight 1 is in vacuum and flight 2 includes quadratic drag. Each plot stops at that body's landing. Only flight 1 uses constant acceleration and conservation of mechanical energy. The model uses a 1 kg projectile.
- Circular motion takes 5 s per turn. The speed stays constant as the velocity changes direction. Radius in the rotating mesh uses 80 scene units per metre. The instantaneous angular forms of P051 and P052 apply to nonuniform rotation.
- The two 1 kg bodies exchange momentum instantaneously at 2 s. The graphs show a jump. P054 uses the impulse form. The energy transferred to internal degrees of freedom equals the decrease in total kinetic energy.
- Both cylinders have mass 2 kg, outer radius 1 m and torque 1.12 N·m. The hollow cylinder's inner radius is 26/46 m, matching the mesh. In single mode the selected shape determines the moment of inertia.
- P117–P122 and the new quantities start at grade 10. The existing profile and relevance policy still controls visibility. A formula post with several matching scenarios offers a selector and mounts one player at a time.
