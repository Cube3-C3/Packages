#!/usr/bin/env python3
"""Compare a Matchin run with the frozen pre-refactor proofs."""

import argparse
import json
from pathlib import Path

from verify_reference import load


BASELINE = Path(__file__).resolve().parent / "versions" / "matchin-1.0-logic-equivalence"
SUITES = {
    "transformations": "results.json",
    "inference": "inference-results.json",
    "membership": "results.json",
    "equivalence": "results.json",
}
METADATA = {"elapsed_ms", "source_revision"}


def evidence(value):
    if isinstance(value, dict):
        return {key: evidence(item) for key, item in value.items() if key not in METADATA}
    if isinstance(value, list):
        return [evidence(item) for item in value]
    return value


def compare(candidate, baseline):
    results = {}
    for suite, filename in SUITES.items():
        expected = load(baseline, suite, filename)
        actual = load(candidate, suite, filename)
        before = {case["id"]: case for case in expected["cases"]}
        after = {case["id"]: case for case in actual["cases"]}
        changes = sorted(case for case in before.keys() & after.keys()
                         if evidence(before[case]) != evidence(after[case]))
        checks = {
            "baseline_cases": len(expected["cases"]),
            "candidate_cases": len(actual["cases"]),
            "missing": sorted(before.keys() - after.keys()),
            "added": sorted(after.keys() - before.keys()),
            "changed": changes,
        }
        same = (
            before.keys() == after.keys() and not changes
            and len(before) == len(after) == checks["baseline_cases"] == checks["candidate_cases"]
        )
        if suite in {"transformations", "inference"}:
            checks.update(
                same_budgets=expected["limits"] == actual["limits"],
                same_catalogues=expected["source"]["sha256"] == actual["source"]["sha256"],
                same_dependencies=(
                    load(baseline, suite, "dependencies.json") == load(candidate, suite, "dependencies.json")
                ),
            )
            same = same and all(checks[key] for key in ("same_budgets", "same_catalogues", "same_dependencies"))
        results[suite] = {"status": "PASS" if same else "FAIL", **checks}
    return results


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--baseline", type=Path, default=BASELINE)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    suites = compare(args.candidate, args.baseline)
    passed = all(row["status"] == "PASS" for row in suites.values())
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps({"status": "PASS" if passed else "FAIL", "suites": suites}, indent=2) + "\n")
    for suite, row in suites.items():
        print(row["status"], suite, row["candidate_cases"])
    if not passed:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
