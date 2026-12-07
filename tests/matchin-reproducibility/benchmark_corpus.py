#!/usr/bin/env python3
"""Compare verification time on identical, already replayed task instances."""

import argparse
import json
from pathlib import Path
import shutil
from statistics import median

from playwright.sync_api import sync_playwright
from verify_async import CATALOGUE_REVISION, ROOT


def measure(browser, build, cases):
    page = browser.new_page()
    root_url = "http://matchin.test/standalone?ref=" + CATALOGUE_REVISION
    prefix = f"https://raw.githubusercontent.com/Cube3-C3/Packages/{CATALOGUE_REVISION}/math_data/"

    def serve(route):
        url = route.request.url
        if url == root_url:
            route.fulfill(path=build, content_type="text/html; charset=utf-8")
        elif url in {prefix + "transformations.catalog.json", prefix + "inference.catalog.json"}:
            route.fulfill(path=ROOT / "math_data" / url.removeprefix(prefix), content_type="application/json")
        else:
            route.abort()

    try:
        page.route("**/*", serve)
        page.goto(root_url)
        page.wait_for_function("Matchin.physics.store.status === 'ready'")
        return page.evaluate("""cases => {
          function read(text) {
            const editor = new Mathin.Editor({cache:false});
            try {
              const view = editor.dispatch({type:'INSERT',text,origin:'PASTE'});
              if (!view.complete || view.rejection) throw Error(text);
              return view.expressionTree;
            } finally { editor.dispose(); }
          }
          return cases.map(({id,sample,source,tested_result}) => {
            const left = read(source), right = read(tested_result);
            const run = () => Matchin.equivalence.evaluate(left,right,undefined,{
              registry:Mathin.registry,solutionSets:true,solutionSetCache:false,autoODZ:false
            });
            const result = run();
            const samples = Array.from({length:5},() => {
              const start = performance.now();
              run();
              return performance.now()-start;
            }).sort((a,b) => a-b);
            return {id,sample,verified:result.fullyVerified,ms:samples[2]};
          });
        }""", cases)
    finally:
        page.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--baseline", type=Path, required=True)
    parser.add_argument("--candidate", type=Path, required=True)
    parser.add_argument("--tasks", type=Path, required=True)
    parser.add_argument("--out", type=Path, required=True)
    parser.add_argument("--chromium", default=shutil.which("chromium"))
    args = parser.parse_args()
    task_cases = json.loads(args.tasks.read_text())["cases"]
    groups = {"logarithms": {"EX019", "EX020", "EX021"}, "controls": {"EQ001", "EQ007", "EQ012", "EX003", "EX007", "EX014"}}
    groups = {
        group: [{"id": row["id"], **instance} for row in task_cases if row["id"] in ids for instance in row["instances"]]
        for group, ids in groups.items()
    }
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium)
        reports = {"chromium": browser.version, "catalogue": CATALOGUE_REVISION}
        builds = (("baseline", args.baseline), ("candidate", args.candidate))
        for group, cases in groups.items():
            samples = {label: [] for label, _ in builds}
            for round_number in range(4):
                order = builds if round_number % 2 == 0 else builds[::-1]
                for label, build in order:
                    samples[label].append(measure(browser, build, cases))
            reports[group] = {}
            for label, rounds in samples.items():
                rows = []
                for series in zip(*rounds):
                    if len({row["verified"] for row in series}) != 1:
                        raise ValueError(f"Unstable verdict for {series[0]['id']}")
                    rows.append({**series[0], "ms": median(row["ms"] for row in series)})
                round_medians = [median(row["ms"] for row in run) for run in rounds]
                reports[group][label] = {"verified": sum(row["verified"] for row in rows),
                                         "median_ms": median(row["ms"] for row in rows),
                                         "round_medians_ms": round_medians, "cases": rows}
                result = reports[group][label]
                print(group, label, result["verified"], f"{result['median_ms']:.2f} ms", flush=True)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(json.dumps(reports, ensure_ascii=False, indent=2) + "\n")


if __name__ == "__main__":
    main()
