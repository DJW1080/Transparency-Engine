"""Loopback-only manual test page and image server. Run python3 tests/fixture.py."""

import argparse
import base64
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Event, Thread
from urllib.parse import urlsplit


PIXEL = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUB"
    "AScY42YAAAAASUVORK5CYII="
)
MARKER = "fixture-private-query"
PAGE = """<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<link rel="icon" href="data:,">
<title>Transparency Engine test page</title>
<style>
  body{font:16px/1.55 system-ui,sans-serif;color:#19364c;margin:10vh auto;padding:1em;max-width:36em}
  h1{font-size:1.6em}
  button{background:#145f98;color:white;border:0;font:inherit;padding:.5em 1em;border-radius:.45em}
  button:disabled{opacity:.55}
  output{display:block;margin:.6em 0 1.6em;font-weight:600}
</style>
<h1>Transparency Engine test page</h1>
<p>This page runs on your computer. It reads a test drawing once on load.
The drawing and its pixels stay in the page.</p>
<button id="read">Read the drawing again</button>
<output id="reads" aria-live="polite"></output>
<p>Each attempt requests a fixed one-pixel image from 127.0.0.1, a different
host on the same computer. The terminal counts requests that reach the server.</p>
<button id="request">Request the image</button>
<output id="result" aria-live="polite">No attempts yet</output>
<script>
const result = document.querySelector('#result')
const button = document.querySelector('#request')
let reads = 0, attempts = 0
function readDrawing() {
  const drawing = document.createElement('canvas')
  drawing.getContext('2d').fillRect(1, 1, 2, 2)
  drawing.toDataURL()
  document.querySelector('#reads').textContent = 'Canvas reads: ' + ++reads
}
document.querySelector('#read').onclick = readDrawing
readDrawing()
button.onclick = () => {
  button.disabled = true
  result.textContent = 'Request pending'
  const image = new Image()
  image.onload = image.onerror = event => {
    const label = event.type === 'load' ? 'image received' : 'image unavailable'
    result.textContent = 'Attempt ' + attempts + ': ' + label
    button.disabled = false
  }
  image.src = 'http://127.0.0.1:' + location.port + '/pixel.png?__MARKER__=' + ++attempts
}
</script>
</html>""".replace("__MARKER__", MARKER).encode()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_GET(self):
        host = self.headers.get("Host", "")
        port = self.server.server_port
        path = urlsplit(self.path).path
        if host == f"localhost:{port}" and path == "/":
            mime, data = "text/html; charset=utf-8", PAGE
        elif host == f"127.0.0.1:{port}" and path == "/pixel.png":
            mime, data = "image/png", PIXEL
            self.server.hits += 1
            if self.server.verbose:
                print(f"Image requests received: {self.server.hits}", flush=True)
        else:
            return self.send_error(404)
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)


@contextmanager
def serve(port=0, verbose=False):
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        server.hits = 0
        server.verbose = verbose
        server.url = f"http://localhost:{server.server_port}/"
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield server
        finally:
            server.shutdown()
            worker.join()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    with serve(parser.parse_args().port, verbose=True) as server:
        print(f"Open {server.url} in Firefox. Press Ctrl+C here to stop.", flush=True)
        try:
            Event().wait()
        except KeyboardInterrupt:
            pass
