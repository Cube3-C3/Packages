#!/usr/bin/env python3
"""Offline regression contour for the catalogue and Mathin HTML fixture."""

import argparse
import csv
import hashlib
import importlib.util
import json
import shutil
import sys
import time
from collections import Counter
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import sync_playwright

from instrument import instrument

HERE = Path(__file__).resolve().parent
REVISION = "bab4bdb2f7c45554a227a99ff75ca99c058d8666"
CONSTRAINTS_REVISION = "3ec619dcf63c30048a7d2f81bed311fe7ab9a5f7"
EXPECTED_BUILD = "601c97668392ace85d9fa80944c00dc53753fd7805b4f026686b7e9a1e724396"
CATALOGS = ("transformations.catalog.json", "inference.catalog.json", "constraints.json")
MODES = ("directed", "common", "native")
GIT_BLOBS = {
    CATALOGS[0]: "640ce917ea66c771b1ea0e4af7676015c6c7a0b8",
    CATALOGS[1]: "d2fb1a1f4fae2615ea353ca40fec5f8e9b233005",
    CATALOGS[2]: "645be7384b8c134270ed91e5d2d2a6ba3aa185c6",
}


def json_text(value):
    return json.dumps(value, ensure_ascii=False, indent=2) + "\n"


def finite_int(value):
    value = int(value)
    if value <= 0:
        raise argparse.ArgumentTypeError("must be a positive integer")
    return value


def digest(blob):
    return hashlib.sha256(blob).hexdigest()


def browser_run(build, catalogs, revision, executable, selected, limits,
                suite, build_sha, adapter, instrumenter):
    pages = {name: (catalogs / name).read_bytes() for name in CATALOGS}
    inputs = {name: json.loads(blob) for name, blob in pages.items()}
    for name, blob in pages.items():
        git_blob = hashlib.sha1(f"blob {len(blob)}\0".encode() + blob).hexdigest()
        if (revision == REVISION or name == CATALOGS[2]) and git_blob != GIT_BLOBS[name]:
            raise ValueError(f"{name}: file does not match the pinned Git object")
    for name in CATALOGS[:2]:
        catalogue = inputs[name]
        ids = [row["rule_id"] for row in catalogue["rules"]]
        if len(set(ids)) != len(ids) or len(ids) != catalogue["rule_count"]:
            raise ValueError(f"{name}: declared rule count or IDs do not agree")
    html = build.read_bytes()
    if digest(html) != build_sha:
        raise ValueError(f"Unexpected HTML SHA-256. Expected {build_sha}.")
    observed = instrumenter(html.decode(), adapter.read_text()).encode()
    origin = "http://matchin.test"
    loaded = set()
    errors = []

    def serve(route):
        url = urlparse(route.request.url)
        if url.netloc == "matchin.test" and url.path in ("/observed", "/stock"):
            route.fulfill(body=observed if url.path == "/observed" else html, content_type="text/html; charset=utf-8")
        elif url.netloc == "raw.githubusercontent.com" and url.path.startswith(f"/Cube3-C3/Packages/{revision}/math_data/"):
            name = url.path.rsplit("/", 1)[-1]
            if name in CATALOGS[:2]:
                loaded.add(name)
                route.fulfill(body=pages[name], content_type="application/json")
            else:
                route.abort()
        else:
            route.abort()

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=executable)
        page = browser.new_page()
        page.route("**/*", serve)
        page.on("pageerror", lambda error: errors.append(str(error)))
        def navigate(target, route):
            target.goto(f"{origin}/{route}?ref={revision}")
            target.wait_for_function(
                "['ready','stale','error'].includes(globalThis.Matchin?.physics.store.status)",
                timeout=30_000,
            )

        navigate(page, "observed")
        status = page.evaluate("({status: Matchin.physics.store.status, error: Matchin.physics.store.error})")
        if status["status"] != "ready" or loaded != set(CATALOGS[:2]) or errors:
            raise RuntimeError(f"Exact local catalog load failed: {status}, {loaded}, {errors}")
        metadata = page.evaluate("MatchinContour.load()")
        if metadata["source"]["revision"] != revision:
            raise RuntimeError("The engine loaded a different revision")
        source_ids = [row["rule_id"] for row in inputs[CATALOGS[0]]["rules"]]
        inference_ids = [row["rule_id"] for row in inputs[CATALOGS[1]]["rules"]]
        if metadata["transformation_ids"] != source_ids:
            raise RuntimeError("The compiled transformation registry differs from the catalogue")
        if [row["id"] for row in metadata["inference"]["rules"]] != inference_ids:
            raise RuntimeError("The compiled inference registry differs from the catalogue")
        constraints_match = page.evaluate(
            """rows => {
              const sorted = value => Array.isArray(value) ? value.map(sorted)
                : value && typeof value === 'object'
                  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, sorted(value[key])]))
                  : value;
              return JSON.stringify(sorted(rows)) ===
                JSON.stringify(sorted(Matchin.physics.store.catalogue.math.constraints));
            }""",
            inputs[CATALOGS[2]],
        )
        if not constraints_match:
            raise RuntimeError("Packaged constraints differ from Mathin's bundled compatibility snapshot")
        test_ids = source_ids if suite == "transformations" else inference_ids
        unknown = set(selected) - set(test_ids)
        if unknown:
            raise ValueError(f"Unknown rule IDs: {sorted(unknown)}")
        rule_ids = [rule_id for rule_id in test_ids if not selected or rule_id in selected]
        case_limits = {**metadata["limits"], **limits}
        header = {
            "schema_version": 1, "suite": suite,
            "fixture": {"name": build.name, "sha256": digest(html), "chromium": browser.version},
            "source": {"repo": "Cube3-C3/Packages", "branch": "dev", "revision": revision,
                       "constraints_revision": CONSTRAINTS_REVISION,
                       "sha256": {name: digest(blob) for name, blob in pages.items()}},
            "limits": case_limits, "catalogue": metadata["catalogue"],
            "strategies": metadata["strategies"], "inference": metadata["inference"],
        }
        if suite == "inference":
            profile = metadata["inference"]["status"]
            if profile == "COMPILED_NO_EXECUTOR":
                header["cases"] = [
                    {"id": rule_id, "status": "BLOCKED", "reason": profile} for rule_id in rule_ids
                ]
                return header
            if profile == "NUMERIC_MEMBERSHIP_ODZ":
                header["cases"] = page.evaluate(
                    "ids => ids.map(id => MatchinContour.checkNumericInference(id))", rule_ids
                )
                return header

        stock = None
        if suite == "transformations":
            stock = browser.new_page()
            stock.route("**/*", serve)
            stock.on("pageerror", lambda error: errors.append(str(error)))
            navigate(stock, "stock")
            if stock.evaluate("Matchin.physics.store.status") != "ready":
                raise RuntimeError("Stock fixture did not load the catalogues")
        cases = []
        for rule_id in rule_ids:
            method = "check" if suite == "transformations" else "checkInference"
            case = page.evaluate(f"([id, limits]) => MatchinContour.{method}(id, limits)", [rule_id, case_limits])
            if stock:
                replay = stock.evaluate(
                    """({id, limits, reference, candidate, initialDomain}) => {
                      const {math} = Matchin.physics.store.catalogue;
                      const filter = rows => rows.filter(rule => rule.id !== id);
                      const mathCatalogue = {...math, limits, automatic: filter(math.automatic), manual: filter(math.manual),
                        compiledRuleIds: math.compiledRuleIds.filter(ruleId => ruleId !== id),
                        transformations: {...math.transformations, rules: filter(math.transformations.rules)}};
                      return __MatchinMathRuntime.compare(reference, candidate, Matchin.equivalence.chooseTarget(reference),
                        {registry: Matchin.registry, mathCatalogue, initialDomain, domain: initialDomain, autoODZ: false});
                    }""",
                    {"id": rule_id, "limits": case_limits, **case.pop("stock_input")},
                )
                if replay != case["native"]["raw"]:
                    raise AssertionError(f"{rule_id}: instrumentation changed the stock comparison")
                case["control"]["stock_parity"] = "PASS"
            cases.append(case)
            outcomes = ({mode: case[mode]["status"] for mode in MODES} if suite == "transformations"
                        else {f"{profile}:{direction}": result["status"]
                              for profile in ("direct", "ablated")
                              for direction, result in case[profile].items()})
            print(" ".join([rule_id, *(f"{mode}={outcome}" for mode, outcome in outcomes.items())]), file=sys.stderr)
        if errors:
            raise RuntimeError(f"Browser errors: {errors}")
        return {**header, "cases": cases}


def validate(report, catalog_count, modes):
    cases = report["cases"]
    for case in cases:
        target = case["id"]
        assert target not in case["ablated_registry"]["ids"]
        assert len(case["ablated_registry"]["ids"]) == catalog_count - 1
        assert case["control"]["direct_matches_target"], target
        for mode in modes:
            result = case[mode]
            assert target not in result["rule_ids"], (target, mode)
            assert result["status"] in {"PROVED", "NO_PATH", "BUDGET_EXHAUSTED", "UNVERIFIED"}
            if result["status"] == "BUDGET_EXHAUSTED":
                assert result["cut_reasons"], (target, mode)
            if result["status"] == "PROVED":
                assert result["witness"] and case["endpoint"]["ok"], (target, mode)
                for side in ("left", "right"):
                    for step in result["witness"][side]:
                        assert step["raw_check"]["ok"] and step["canonical_check"]["ok"], (target, mode)
                if mode == "directed":
                    assert result["witness"]["right"][-1]["depth"] == 0
                if mode != "native":
                    left = result["witness"]["left"][-1]["canonical"]
                    right = result["witness"]["right"][-1]["canonical"]
                    assert left == right, (target, mode)


def write_results(report, out, modes):
    cases = report["cases"]
    out.mkdir(parents=True, exist_ok=True)
    (out / "results.json").write_text(json_text(report))
    nodes = [{"id": row["id"], "family": row["family"], "mode": row["mode"]} for row in cases]
    edges = []
    certified = {"directed": 0, "common_only": 0, "native_only": 0}
    for case in cases:
        for mode in modes:
            result = case[mode]
            if result["status"] != "PROVED":
                continue
            for side in ("left", "right"):
                for step in result["witness"][side]:
                    if step["rule"] is not None:
                        edges.append({"target": case["id"], "uses": step["rule"], "mode": mode,
                                      "side": side, "step": step["depth"]})
        if case["directed"]["status"] == "PROVED":
            certified["directed"] += 1
        elif "common" in modes and case["common"]["status"] == "PROVED":
            certified["common_only"] += 1
        elif "native" in modes and case["native"]["status"] == "PROVED":
            certified["native_only"] += 1
    nodes.extend({"id": rule_id, "tested": False} for rule_id in sorted(
        {edge["uses"] for edge in edges} - {row["id"] for row in nodes}
    ))
    graph = {"orientation": "target -> rule used by a verified witness", "nodes": nodes, "edges": edges}
    (out / "dependencies.json").write_text(json_text(graph))
    styles = {"directed": "solid", "common": "dashed", "native": "dotted"}
    groups = sorted({(edge["target"], edge["uses"], edge["mode"]) for edge in edges})
    dot = ["digraph Matchin {", "  rankdir=LR;"]
    dot += [f'  "{node["id"]}";' for node in nodes]
    dot += [f'  "{target}" -> "{uses}" [style={styles[mode]}, label="{mode}"];' for target, uses, mode in groups]
    (out / "dependencies.dot").write_text("\n".join(dot + ["}"]) + "\n")
    with (out / "cases.csv").open("w", newline="") as stream:
        writer = csv.writer(stream, lineterminator="\n")
        writer.writerow(["rule", "family", "catalog_mode", "profile", "status", "source_domain",
                         "output_domain", "output_dimensions", "proof_depth", "deepest_left",
                         "deepest_right", "runtime_states", "expanded_states",
                         "runtime_transitions", "matcher_calls", "matcher_work",
                         "observed_ms", "dependencies", "limits"])
        for case in cases:
            for mode in modes:
                row = case[mode]
                m = row["metrics"]
                proof = row["raw"].get("proof", {})
                writer.writerow([
                    case["id"], case["family"], case["mode"], mode, row["status"],
                    case["control"]["source_established"], case["endpoint"]["domain"]["status"],
                    case["endpoint"]["dimension"]["status"], row["depth"], *m["deepest_discovered"],
                    proof.get("states"), sum(m["expanded"]), proof.get("transitions"),
                    m["matcher_calls"], m["matcher_work"], round(m["elapsed_ms"], 3),
                    " ".join(row["rule_ids"]), " ".join(row["cut_reasons"]),
                ])
    summary = {
        "cases": len(cases),
        "catalog_modes": dict(Counter(case["mode"] for case in cases)),
        "statuses": {mode: dict(Counter(case[mode]["status"] for case in cases)) for mode in modes},
        "proof_profile": certified, "dependency_steps": len(edges),
        "controls": {
            "structural_positive": sum(case["control"]["direct_matches_target"] for case in cases),
            "executed_own_rule": sum(case["id"] in (case["control"]["only_rule"] or {}).get("proof", {}).get("rule_ids", []) for case in cases),
            "established_source": sum(case["control"]["source_established"] for case in cases),
            "endpoint_domain": sum(case["endpoint"]["domain"]["ok"] for case in cases),
            "endpoint_dimension": sum(case["endpoint"]["dimension"]["ok"] for case in cases),
            "accepted_full_registry": sum(bool((case["control"]["full_registry"] or {}).get("ok")) for case in cases),
            "stock_parity": sum(case["control"].get("stock_parity") == "PASS" for case in cases),
        },
        "work": {mode: {
            "match_calls": sum(case[mode]["metrics"]["matcher_calls"] for case in cases),
            "matcher_work": sum(case[mode]["metrics"]["matcher_work"] for case in cases),
            "expanded_states": sum(sum(case[mode]["metrics"]["expanded"]) for case in cases),
            "registered_states": sum(case[mode]["raw"].get("proof", {}).get("states", 0) for case in cases),
            "elapsed_ms": round(sum(case[mode]["metrics"]["elapsed_ms"] for case in cases), 3),
        } for mode in modes},
        "wall_seconds": report["wall_seconds"],
    }
    (out / "summary.json").write_text(json_text(summary))
    print(json_text(summary), end="")


def write_inference_results(report, out):
    cases = report["cases"]
    counters = {profile: Counter() for profile in ("direct", "ablated")}
    errors = []

    def used_rules(value):
        if isinstance(value, dict):
            if isinstance(value.get("rule"), str):
                yield value["rule"]
            yield from value.get("rule_ids", [])
            for item in value.values():
                yield from used_rules(item)
        elif isinstance(value, list):
            for item in value:
                yield from used_rules(item)

    def witness_rules(result):
        steps = {step["id"]: step for step in result["trace"]}
        pending = list(result.get("proofs", []))
        visited = set()
        while pending:
            step_id = pending.pop()
            if step_id in visited:
                continue
            visited.add(step_id)
            step = steps[step_id]
            yield from used_rules(step)
            pending.extend(step.get("premises", []))

    edges = []
    directions = {direction: Counter() for direction in ("forward", "backward")}
    for case in cases:
        target = case["id"]
        assert target not in case["ablated_rule_ids"]
        assert len(case["ablated_rule_ids"]) == report["inference"]["rule_count"] - 1
        for direction, result in case["direct"].items():
            rules = set(used_rules(result))
            if result["status"] != "established" or target not in rules:
                errors.append(f"{target}:{direction}: {result.get('reason', result['status'])}")
                counters["direct"]["FAIL"] += 1
            else:
                counters["direct"]["PASS"] += 1
        for direction, result in case["ablated"].items():
            rules = set(used_rules(result))
            assert target not in rules, (target, direction, "excluded rule leaked")
            outcome = result["status"] if result["status"] != "unconfirmed" else result.get("reason", "unconfirmed")
            counters["ablated"][outcome] += 1
            directions[direction][outcome] += 1
            if outcome == "established":
                edges.extend({"target": target, "direction": direction, "uses": rule}
                             for rule in sorted(set(witness_rules(result))))
    out.mkdir(parents=True, exist_ok=True)
    (out / "inference-results.json").write_text(json_text(report))
    (out / "dependencies.json").write_text(json_text({"edges":edges}))
    summary = {
        "rules": len(cases), **counters, "ablated_directions": directions,
        "rules_fully_reproduced": sum(all(result["status"] == "established" for result in case["ablated"].values())
                                    for case in cases),
        "errors": errors, "wall_seconds": report["wall_seconds"],
    }
    (out / "summary.json").write_text(json_text(summary))
    print(json_text(summary),end="")
    if errors:
        raise SystemExit(1)



def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--build", required=True, type=Path)
    parser.add_argument("--catalogs", default=HERE / "catalogs", type=Path)
    parser.add_argument("--revision", default=REVISION)
    parser.add_argument("--suite", choices=["transformations", "inference"], default="transformations")
    parser.add_argument("--build-sha256", default=EXPECTED_BUILD)
    parser.add_argument("--adapter", type=Path, default=HERE / "adapter.js")
    parser.add_argument("--instrumenter", type=Path, help="Alternative Python module exporting instrument(html, adapter)")
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--rule", action="append", default=[])
    for name in ("states", "transitions", "depth"):
        parser.add_argument(f"--max-{name}", type=finite_int)
    args = parser.parse_args()
    limits = {f"max_{name}": getattr(args, f"max_{name}") for name in ("states", "transitions", "depth")
              if getattr(args, f"max_{name}") is not None}
    started = time.monotonic()
    instrumenter = instrument
    if args.instrumenter:
        spec = importlib.util.spec_from_file_location("matchin_custom_instrumenter", args.instrumenter)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        instrumenter = module.instrument
    report = browser_run(args.build, args.catalogs, args.revision, args.chromium, args.rule, limits,
                         args.suite, args.build_sha256, args.adapter, instrumenter)
    report["wall_seconds"] = round(time.monotonic() - started, 3)
    if args.suite == "inference" and report["inference"]["status"] in {"COMPILED_NO_EXECUTOR", "NUMERIC_MEMBERSHIP_ODZ"}:
        args.out.mkdir(parents=True, exist_ok=True)
        (args.out / "inference-results.json").write_text(json_text(report))
        statuses = Counter(row["status"] for row in report["cases"])
        print(json_text({"compiled": report["inference"]["rule_count"], "statuses": statuses}), end="")
        if statuses["FAIL"]:
            raise SystemExit(1)
        return
    if args.suite == "inference" and report["inference"]["status"] == "BIDIRECTIONAL_LOGIC":
        write_inference_results(report,args.out)
        return
    catalogue = report["catalogue"] if args.suite == "transformations" else report["inference"]
    modes = MODES if args.suite == "transformations" else ("directed",)
    assert len(report["cases"]) == (len(set(args.rule)) if args.rule else catalogue["rule_count"])
    validate(report, catalogue["rule_count"], modes)
    write_results(report, args.out, modes)


if __name__ == "__main__":
    main()
