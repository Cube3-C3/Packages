#!/usr/bin/env python3
"""Build a self-contained HTML copy of Matchin."""

import argparse
import re
from pathlib import Path


LOCAL_ASSET = re.compile(
    rb'<link rel="stylesheet" href="\./(?P<style>[\w.-]+\.css)">|'
    rb'<script(?P<proof> data-proof-runtime)? src="\./(?P<script>[\w.-]+\.js)"></script>|'
    rb'<script type="application/json" id="(?P<id>[\w-]+)" data-src="\./(?P<data>[\w.-]+\.json)"></script>'
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    source = Path(__file__).resolve().parent
    html = (source / "index.html").read_bytes()
    names = [match.group(match.lastgroup).decode("ascii") for match in LOCAL_ASSET.finditer(html)]
    if not names or len(set(names)) != len(names):
        parser.error("Expected each local asset once in index.html.")
    output = args.output.resolve()
    if output.parent == source and output.name in {"index.html", "pack.py", *names}:
        parser.error("Choose an output path separate from the source files.")

    def inline(match):
        filename = match.group(match.lastgroup).decode("ascii")
        content = (source / filename).read_bytes()
        tag = b"style" if match["style"] else b"script"
        if b"</" + tag in content.lower():
            parser.error(f"{filename} contains a closing HTML tag that cannot be inlined.")
        if match["data"]:
            return b'<script type="application/json" id="' + match["id"] + b'">' + content + b"</script>"
        return b"<" + tag + (match["proof"] or b"") + b">" + content + b"</" + tag + b">"

    args.output.write_bytes(LOCAL_ASSET.sub(inline, html))


if __name__ == "__main__":
    main()
