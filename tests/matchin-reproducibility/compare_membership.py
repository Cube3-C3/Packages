#!/usr/bin/env python3
"""Compare the stage-1 experiment with the checked-in 79-rule baseline."""

import argparse
from pathlib import Path

from run import MODES, json_text
from verify_reference import load


def compare(baseline, new):
    assert baseline["limits"] == new["limits"], "Search budgets differ"
    old_cases, new_cases = baseline["cases"], new["cases"]
    assert len(old_cases) == len(new_cases) == 79
    assert [case["id"] for case in old_cases] == [case["id"] for case in new_cases]
    changes = {}
    power = {}
    for previous, current in zip(old_cases, new_cases):
        rule_id = current["id"]
        assert current["input"] == previous["input"] and current["output"] == previous["output"]
        assert current["guards"] == previous["guards"]
        assert current["control"]["stock_parity"] == "PASS"
        old = {mode: previous[mode]["status"] for mode in MODES}
        updated = {mode: current[mode]["status"] for mode in MODES}
        if old != updated:
            changes[rule_id] = {"baseline": old, "stage_one": updated}
        if rule_id in {f"P{i:03}" for i in range(2, 8)}:
            assert all(row["result"] is True for row in current["control"]["guard_checks"])
            assert current["control"]["full_registry"]["proof"]["rule_ids"] == [rule_id]
            assert current["endpoint"]["domain"]["ok"]
            assert not any(condition["source"] == "math_data:real-power-base" for condition in current["domain"]["conditions"])
            assert current["endpoint"]["dimension"]["ok"] == (rule_id not in {"P006", "P007"})
            power[rule_id] = {
                "guard_checks": current["control"]["guard_checks"],
                "source_domain": current["domain"],
                "endpoint_domain": current["endpoint"]["domain"]["status"],
                "endpoint_dimensions": current["endpoint"]["dimension"]["status"],
                "ablated": updated,
            }
    assert set(changes) == {"P002", "P003", "P004", "P005"}, changes
    return {"baseline_fixture": baseline["fixture"], "candidate_fixture": new["fixture"],
            "limits": new["limits"], "status_changes": changes, "power_rules": power}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", type=Path, help="directory with the fresh full results")
    parser.add_argument("--out", type=Path, required=True)
    args = parser.parse_args()
    baseline = load(Path(__file__).resolve().parent / "runs", "full", "results.json")
    result = compare(baseline, load(args.candidate, "results.json"))
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json_text(result))
    print("PASS 79 identical reference cases, identical budgets and the expected P002–P007 outcomes")


if __name__ == "__main__":
    main()
