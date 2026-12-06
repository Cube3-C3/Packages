#!/usr/bin/env python3
"""Build a self-contained HTML copy of Matchin."""

import argparse
from pathlib import Path


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    source = Path(__file__).resolve().parent
    html = (source / "index.html").read_bytes()
    assets = (
        (b'<link rel="stylesheet" href="./matchin.css">', "matchin.css", b"style"),
        (b'<script src="./numeric-inference.js"></script>', "numeric-inference.js", b"script"),
        (b'<script src="./logic-inference.js"></script>', "logic-inference.js", b"script"),
        (b'<script src="./matchin.js"></script>', "matchin.js", b"script"),
    )
    output = args.output.resolve()
    if output.parent == source and output.name in {"index.html", "pack.py", *(name for _, name, _ in assets)}:
        parser.error("Choose an output path separate from the source files.")
    for reference, filename, tag in assets:
        if html.count(reference) != 1:
            parser.error(f"Expected one HTML reference to {filename}.")
        content = (source / filename).read_bytes()
        if b"</" + tag in content.lower():
            parser.error(f"{filename} contains a closing HTML tag that cannot be inlined.")
        html = html.replace(reference, b"<" + tag + b">" + content + b"</" + tag + b">")
    args.output.write_bytes(html)


if __name__ == "__main__":
    main()
