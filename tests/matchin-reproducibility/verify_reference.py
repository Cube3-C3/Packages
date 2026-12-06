#!/usr/bin/env python3
"""Check the frozen experiment outcomes independently of timings."""

import argparse
import gzip
import json
from pathlib import Path


def load(root, *parts):
    path = root.joinpath(*parts)
    if path.is_file():
        return json.loads(path.read_text())
    with gzip.open(path.with_suffix(path.suffix + ".gz"), "rt", encoding="utf-8") as stream:
        return json.load(stream)


def verify(root):
    report = load(root, "full", "results.json")
    cases = {case["id"]: case for case in report["cases"]}
    assert len(cases) == 79
    expected_paths = {
        "A003": ["A012", "A011", "A001"],
        "A004": ["A012", "A005"],
        "L008": ["L006", "L005", "R002"],
        "L009": ["L006", "R003"],
        "L014": ["L012", "L009", "A007"],
        "L018": ["L011", "A012", "L008", "A001"],
    }
    assert {rule_id for rule_id, case in cases.items() if case["directed"]["status"] == "PROVED"} == set(expected_paths)
    for rule_id, expected in expected_paths.items():
        witness = cases[rule_id]["directed"]["witness"]
        assert [step["rule"] for step in witness["left"][1:]] == expected
        assert witness["right"][-1]["depth"] == 0
    assert {
        rule_id for rule_id, case in cases.items()
        if case["common"]["status"] == "PROVED" and case["directed"]["status"] == "NO_PATH"
    } == {"P010", "L017"}
    assert cases["T005"]["directed"]["status"] == "NO_PATH"
    assert cases["R003"]["native"]["status"] == "PROVED"
    assert not cases["R003"]["native"]["rule_ids"]
    assert cases["R003"]["endpoint"]["domain"]["status"] == "included"
    assert cases["P003"]["control"]["guard_checks"][0]["result"] is None
    assert cases["L010"]["native"]["raw"]["ok"] and not cases["L010"]["endpoint"]["dimension"]["ok"]
    assert cases["L010"]["native"]["status"] == "UNVERIFIED"
    assert all(case["control"]["stock_parity"] == "PASS" for case in cases.values())
    print("PASS 79 ablations, stock parity, witness paths, ODZ, blocked dimensions")

    budget = {case["id"]: case for case in load(root, "budget", "results.json")["cases"]}
    assert budget["A003"]["directed"]["status"] == "BUDGET_EXHAUSTED"
    assert "depth" in budget["A003"]["directed"]["cut_reasons"]
    assert budget["L017"]["common"]["status"] == "BUDGET_EXHAUSTED"
    assert "transitions" in budget["L017"]["common"]["cut_reasons"]
    assert budget["T005"]["directed"]["status"] == "NO_PATH"
    print("PASS exhausted depth and transitions distinguished from an exhausted frontier")

    logic = load(root, "inference", "inference-results.json")
    assert len(logic["inference"]["rules"]) == len(logic["cases"]) == 27
    assert all(row["status"] == "BLOCKED" and row["reason"] == "COMPILED_NO_EXECUTOR" for row in logic["cases"])
    print("PASS 27 inference rules compile and execution is reported as BLOCKED")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("run_directory", type=Path)
    verify(parser.parse_args().run_directory)
