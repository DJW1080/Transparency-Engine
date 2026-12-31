"""Build an offline review page from the shipped popup components. No extension APIs required."""
import base64
import hashlib
import json
import re
from pathlib import Path

TOOLS = Path(__file__).resolve().parent
ROOT = TOOLS.parent
EXT = ROOT / "extension"


def read(path):
    return path.read_text(encoding="utf-8")


def digest(source):
    return base64.b64encode(hashlib.sha256(source.encode()).digest()).decode()


def build(directory=ROOT / "output"):
    version = json.loads(read(EXT / "manifest.json"))["version"]
    popup = read(EXT / "popup.html")

    # Keep the real map markup, including its keyboard controls and activity template.
    def section(start, end):
        left = popup.index(start)
        return popup[left:popup.index(end, left)]

    symbols = section("<svg hidden", "<header>").rstrip()
    graph = section('<div class="map-bar">', '\n      </div>\n      <div class="map-investigation">')
    story = section('<section id="actionStory"', '\n      </div>\n      <section id="mapSelection"')
    selection = section('<section id="mapSelection"', '\n    </section>')
    template = section('<template id="event"', '</body>')
    story = story.replace('<button id="autoSettings">Auto-save settings</button>', '<span id="autoSettings" hidden></span>')
    graph = graph.replace('Back to live', 'Exit replay').replace(
        'Tab controls and exports apply to the live page.', 'Replay does not repeat any requests.')
    styles = re.findall(r'<link rel="stylesheet" href="([\w.-]+)">', popup)
    scripts = re.findall(r'<script defer src="([\w.-]+)"></script>', popup)
    css = '\n'.join([read(EXT / path) for path in styles] + [read(TOOLS / 'review-demo.css')])
    parts = []
    for name in scripts:
        if name in ('popup.js', 'receipts.js'):
            continue
        source = read(EXT / name)
        if name == 'live-map.js':
            # The example has no observed browser tab, persistent history or site permissions.
            source = source.replace('"Current tab"', '"Example page"').replace('"Live trace map"', '"Trace map"')
            source = source.replace('"Live details"', '"Full details"')
        parts.append(source)
    js = '\n'.join(parts + [read(TOOLS / 'review-demo.js')])
    if '</script' in js.lower() or '</style' in css.lower():
        raise ValueError('Unsafe embedded source')
    shield = base64.b64encode((EXT / "shield.svg").read_bytes()).decode()
    output = directory / f'Transparency-Engine-{version}-Review.html'
    output.parent.mkdir(exist_ok=True)
    output.write_text(f'''<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; base-uri 'none'; form-action 'none'; img-src data:; script-src 'sha256-{digest(js)}'; style-src 'sha256-{digest(css)}'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Transparency Engine · Offline demo</title>
<link rel="icon" href="data:image/svg+xml;base64,{shield}">
<style>{css}</style>
</head>
<body class="standalone">
{symbols}
<header>
  <img width="32" height="32" src="data:image/svg+xml;base64,{shield}" alt="">
  <h1>Transparency Engine <small>{version}</small></h1>
  <span class="demo-badge">Offline demo</span>
</header>
<main id="home">
  <div class="demo-picker">
    <div role="group" aria-label="Choose a fictional example" id="examples">
      <button data-example="article">News article</button>
      <button data-example="checkout">Checkout</button>
      <button data-example="quiet">Quiet click</button>
    </div>
    <p>Fictional examples. No websites are contacted or monitored.</p>
  </div>
  <div class="demo-intro" aria-live="polite" aria-atomic="true">
    <h2 id="scenario"></h2>
    <p id="context"></p>
  </div>
  <noscript>Open this file in a browser with JavaScript enabled to try the interactive map.</noscript>
  <p id="error" role="alert" hidden></p>
  <section id="liveMap" aria-label="Example investigation" hidden>
    <div class="demo-overview">{graph}{selection}</div>
    <div class="demo-story">{story}</div>
  </section>
  <div class="demo-events">
    <h3>All activity</h3>
    <span id="eventCount"></span>
  </div>
  <section id="activity" class="panel" aria-label="Latest events"></section>
  <div hidden>
    <span id="site"></span><span id="mapTitle"></span><span id="mapHistory"></span>
    <span id="trace"></span><span id="settings"></span><span id="activityTab"></span>
    <span id="rules" hidden></span>
  </div>
</main>
<dialog id="detail" aria-labelledby="detailTitle">
  <div class="demo-detail-heading"><h2 id="detailTitle"></h2><button id="close" autofocus>Close</button></div>
  <div id="content"></div>
</dialog>
{template}
<script>{js}</script>
</body></html>
''', encoding='utf-8', newline='\n')
    return output


if __name__ == "__main__":
    print(build())
