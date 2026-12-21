"""Compare complete module/standalone runs and retain per-formula evidence."""
import argparse
import csv
import json
from collections import Counter, defaultdict
from pathlib import Path

COUNTS = {'education':1200, 'functional':252, 'operations':36, 'trig':130,
          'physics':1344, 'geometry':308, 'transfer':24}


def read(path):
    rows = [json.loads(line) for line in path.read_text().splitlines()]
    counts = Counter(row['group'] for row in rows)
    if counts != COUNTS:
        raise ValueError(f'Incomplete run {path}: {counts}')
    return rows


def summary(rows):
    positive = [row for row in rows if row['expected']]
    negative = [row for row in rows if not row['expected']]
    return {
        'cases': len(rows),
        'positive': len(positive),
        'verified': sum(row['status']=='PASS' for row in positive),
        'negative': len(negative),
        'accepted_invalid': sum(bool(row.get('accepted')) for row in negative),
        'negative_limited_search': sum('logicLimits' in row for row in negative),
        'negative_unconfirmed': sum(row.get('classification') in
            ('unconfirmed','forward-established','backward-established') for row in negative),
        'errors': sum('error' in row for row in rows),
        'failures': sum(row['status']!='PASS' for row in rows),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('module', type=Path)
    parser.add_argument('standalone', type=Path)
    parser.add_argument('--csv', type=Path, required=True)
    args = parser.parse_args()
    module, standalone = read(args.module), read(args.standalone)
    differences = []
    by_formula = defaultdict(list)
    for i,(left,right) in enumerate(zip(module,standalone),1):
        for row in (left,right):
            row.pop('ms',None)
        if left!=right:
            differences.append(i)
        by_formula[left['group'],left['id']].append(left)
    with args.csv.open('w',encoding='utf-8-sig',newline='') as stream:
        writer = csv.DictWriter(stream,fieldnames=['group','id',*summary([])])
        writer.writeheader()
        for (group,key),rows in sorted(by_formula.items()):
            writer.writerow(dict(group=group,id=key,**summary(rows)))
    results = {group:summary([r for r in module if r['group']==group]) for group in COUNTS}
    print(json.dumps(dict(groups=results,total=summary(module),different_lines=differences),indent=2))
    if differences or summary(module)['failures']:
        raise SystemExit(1)


if __name__ == '__main__':
    main()
