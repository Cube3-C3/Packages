#!/usr/bin/env python3
"""Check this logic release against the archived numeric-inference stage."""

import argparse
from collections import Counter
import json
from pathlib import Path

from verify_reference import load


def compare(current):
    root = Path(__file__).resolve().parent
    previous = root / "versions" / "matchin-1.0-inference-stage1"
    old = load(previous, "transformations", "results.json")
    new = load(current, "transformations", "results.json")
    old_summary = load(previous, "transformations", "summary.json")
    new_summary = load(current, "transformations", "summary.json")
    assert old["limits"] == new["limits"]
    assert old_summary["statuses"] == new_summary["statuses"]
    assert old_summary["proof_profile"] == new_summary["proof_profile"]
    assert new_summary["controls"]["executed_own_rule"] == new_summary["controls"]["stock_parity"] == 79
    for before, after in zip(old["cases"], new["cases"], strict=True):
        assert all(before[key] == after[key] for key in ("id", "rewrite", "conditions", "input", "output", "guards"))
        assert all(before[mode]["status"] == after[mode]["status"] and
                   before[mode]["rule_ids"] == after[mode]["rule_ids"] for mode in ("directed", "common", "native"))
    assert load(previous, "transformations", "dependencies.json") == load(current, "transformations", "dependencies.json")

    previous_inference = load(previous, "inference", "results.json")
    new_inference = load(current, "inference", "inference-results.json")
    assert [row["id"] for row in previous_inference["cases"]] == [row["id"] for row in new_inference["cases"]]
    previous_statuses = Counter(case["status"] for case in previous_inference["cases"])
    for case in new_inference["cases"]:
        assert case["direct"]["forward"]["status"] == "established", case["id"]
        if case["connection"] == "equivalence":
            assert case["direct"]["backward"]["status"] == "established", case["id"]
        else:
            assert "backward" not in case["direct"]
    old_membership = load(previous, "membership", "results.json")
    new_membership = load(current, "membership", "results.json")
    assert [(row["id"], row["status"]) for row in old_membership["cases"]] == [
        (row["id"], row["status"]) for row in new_membership["cases"]
    ]
    assert len(new_membership["cases"]) == 26 and all(row["status"] == "PASS" for row in new_membership["cases"])
    scenarios = load(current, "equivalence", "results.json")
    assert all(row["status"] == "PASS" for row in scenarios["cases"])

    return {
        "baseline_fixture": old["fixture"],
        "new_fixture": new["fixture"],
        "limits": new["limits"],
        "transformations": {"before": old_summary["statuses"], "after": new_summary["statuses"]},
        "logic_previous": previous_statuses,
        "logic_current": load(current, "inference", "summary.json"),
        "membership": {"before_pass": len(old_membership["cases"]), "after_pass": len(new_membership["cases"])},
        "equivalence": {"pass": len(scenarios["cases"])},
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    result = compare(args.candidate)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(result,ensure_ascii=False,indent=2)+"\n")
    print("PASS: baseline parity, all direct rule applications and the new equivalence cases")


if __name__ == "__main__":
    main()
