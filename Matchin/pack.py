#!/usr/bin/env python3
"""Build a self-contained HTML copy of Matchin."""

import argparse
import re
from pathlib import Path


ASSET = rb'(?:\./|\.\./(?:shared|Projection|Dotchin|math_data|Fis_data/Ontology)/)[\w.-]+'
LOCAL_ASSET = re.compile(
    rb'<link rel="stylesheet" href="(?P<style>' + ASSET + rb'\.css)">|'
    rb'<script(?P<proof> data-proof-runtime)? src="(?P<script>' + ASSET + rb'\.js)"></script>|'
    rb'<script type="application/json" id="(?P<id>[\w-]+)" data-src="(?P<data>' + ASSET + rb'\.json)"></script>'
)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    source = Path(__file__).resolve().parent
    html = (source / "index.html").read_bytes()
    assets = [(source / match.group(match.lastgroup).decode("ascii")).resolve()
              for match in LOCAL_ASSET.finditer(html)]
    if not assets or len(set(assets)) != len(assets):
        parser.error("Expected each local asset once in index.html.")
    if args.output.resolve() in {source / "index.html", source / "pack.py", *assets}:
        parser.error("Choose an output path separate from the source files.")

    def inline(match):
        asset = source / match.group(match.lastgroup).decode("ascii")
        content = asset.read_bytes()
        tag = b"style" if match["style"] else b"script"
        if b"</" + tag in content.lower():
            parser.error(f"{asset.name} contains a closing HTML tag that cannot be inlined.")
        if match["data"]:
            return b'<script type="application/json" id="' + match["id"] + b'">' + content + b"</script>"
        return b"<" + tag + (match["proof"] or b"") + b">" + content + b"</" + tag + b">"

    args.output.write_bytes(LOCAL_ASSET.sub(inline, html))


if __name__ == "__main__":
    main()
