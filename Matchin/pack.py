#!/usr/bin/env python3
"""Build a self-contained HTML copy of Matchin."""

import argparse
import hashlib
import json
import re
from pathlib import Path


ASSET = rb'(?:\./|\.\./(?:shared|Projection|Dotchin|math_data|Fis_data/Ontology)/)[\w.-]+'
LOCAL_ASSET = re.compile(
    rb'<link rel="stylesheet" href="(?P<style>' + ASSET + rb'\.css)">|'
    rb'<script(?P<proof> data-proof-runtime)? src="(?P<script>' + ASSET + rb'\.js)"></script>|'
    rb'<script type="application/json" id="(?P<id>[\w-]+)" data-src="(?P<data>' + ASSET + rb'\.json)"></script>'
)


# Refresh only the live school data. The coefficient AST and constraints use
# separate legacy contracts kept in editor-core.js.
CATALOGUES = {
    'transformations_catalog': 'math_data/transformations.catalog.json',
    'inference_catalog': 'math_data/inference.catalog.json',
    'physical_catalog': 'Fis_data/physi_formulas.catalog.json',
    'applicability': 'Fis_data/applicability.contexts.json',
    **{key: f'Fis_data/{key}.json' for key in ('domains', 'units')},
    'physi_quant': 'Fis_data/quants.json',
    'usages': 'Fis_data/usage.json',
    'content_policy': 'Projection/content-policy.json',
}


def pack_catalogues(content, root):
    marker = b'const bundledV484='
    before, data = content.split(marker)
    line, after = data.split(b'\n', 1)
    bundle = json.loads(line.rstrip(b';'))
    bundle.update({key: json.loads((root / path).read_bytes()) for key, path in CATALOGUES.items()})
    payload = json.dumps(bundle, ensure_ascii=False, separators=(',', ':')).encode()
    revision = b'packed-' + hashlib.sha256(payload).hexdigest().encode()
    return (before + marker + payload + b';\n' + after).replace(
        b'const packedRevision=null;', b'const packedRevision="' + revision + b'";')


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
    if args.output.resolve() in {source / "index.html", source / "pack.py", *assets, *(source.parent / path for path in CATALOGUES.values())}:
        parser.error("Choose an output path separate from the source files.")

    def inline(match):
        asset = source / match.group(match.lastgroup).decode("ascii")
        content = asset.read_bytes()
        if asset.resolve() == source / "editor-core.js":
            content = pack_catalogues(content, source.parent)
        tag = b"style" if match["style"] else b"script"
        if b"</" + tag in content.lower():
            parser.error(f"{asset.name} contains a closing HTML tag that cannot be inlined.")
        if match["data"]:
            return b'<script type="application/json" id="' + match["id"] + b'">' + content + b"</script>"
        return b"<" + tag + (match["proof"] or b"") + b">" + content + b"</" + tag + b">"

    args.output.write_bytes(LOCAL_ASSET.sub(inline, html))


if __name__ == "__main__":
    main()
