#!/usr/bin/env python3
"""Bundles web/ into one self-contained page (dist/stillroom.html) for the
hosted web version. The host wraps the page in its own document skeleton and
blocks downloads, so the outer tags, home-screen metadata and the Record
button are left out."""
import re
from pathlib import Path

root = Path(__file__).parent
web = root / "web"
html = (web / "index.html").read_text()

body = re.search(r"<body>(.*)</body>", html, re.S).group(1)
body = body.replace('<div class="drag"></div>', "")
body = re.sub(r'\s*<button id="rec".*?</button>', "", body, flags=re.S)
body = re.sub(
    r'<script src="(\w+\.js)"></script>',
    lambda m: "<script>\n" + (web / m.group(1)).read_text() + "\n</script>",
    body,
)

css = (web / "style.css").read_text()
css = css.replace("env(safe-area-inset-top) + 12px", "12px")
css = css.replace("calc(env(safe-area-inset-bottom) + 28px)", "28px")
css += "\n:root { color-scheme: dark; }\nhtml { background: var(--bg); }\n"

out = f"""<title>Stillroom</title>
<meta name="theme-color" content="#14110e">
<style>
{css}
</style>
{body.strip()}
"""
dist = root / "dist"
dist.mkdir(exist_ok=True)
(dist / "stillroom.html").write_text(out)
print(f"wrote dist/stillroom.html ({len(out) // 1024} KB)")
