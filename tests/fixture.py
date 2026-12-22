"""Loopback-only manual test page and image server. Run python3 tests/fixture.py."""

import argparse
import base64
import hashlib
import re
from contextlib import contextmanager
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Lock, Thread
from urllib.parse import parse_qs, urlsplit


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
<button id="pair">Request two images together</button>
<button id="redirect">Load a cacheable image through a redirect</button>
<output id="result" aria-live="polite">No attempts yet</output>
<button id="emptyPost">Send an empty test POST</button>
<output id="postResult" aria-live="polite">This uses the same local destination as the image.</output>
<h2>Trace a read</h2>
<p>In Trace, enable email fields and start watching. This button reads a test address
and makes an unrelated request for a counter. The address stays here.</p>
<input type="email" id="demoEmail" readonly value="trace-example@test.invalid" aria-label="Synthetic email">
<button id="testEmail">Read test email and fetch counter</button>
<output id="testResult" aria-live="polite"></output>
<h2>Compare a confirmed delivery</h2>
<p>Enable the optional URL check in Trace. This button sends only the fixed test
address to the local server. The server checks the address without logging it.</p>
<button id="sendExample">Send the example to the local receiver</button>
<output id="deliveryResult" aria-live="polite"></output>
<button id="readAudio">Read a silent audio buffer</button>
<output id="audioResult" aria-live="polite"></output>
<h2>Follow a generated test address</h2>
<p>In Trace, choose <strong>Follow a generated test address</strong> and start a watch.
Paste only that fictional address below. The first button reads it and fetches an unrelated counter.
The second sends it to this local receiver and checks the receiver’s digest.</p>
<input type="email" autocomplete="off" id="marker" placeholder="Generated test address" aria-label="Generated test address">
<button id="readMarker">Read only and fetch counter</button>
<button id="sendMarker">Send test address locally</button>
<output id="markerResult" aria-live="polite"></output>
<script>
async function checkMarker(send) {
  const output = document.getElementById("markerResult");
  const field = document.getElementById("marker");
  const value = field.value;
  if (location.hostname !== "localhost" || !/^te-[a-f0-9]{32}@example[.]invalid$/.test(value)) {
    output.textContent = "Use localhost and paste only a generated test address.";
    return;
  }
  output.textContent = "Checking…";
  const options = {cache:"no-store", credentials:"omit", redirect:"error", referrerPolicy:"no-referrer"};
  try {
    if (!send) {
      await fetch("/hits", options);
      output.textContent = "Requested the counter without the address.";
      return;
    }
    field.value = "";
    const reply = await fetch("/marker?probe=" + encodeURIComponent(value), options);
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
    const expected = Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join("");
    output.textContent = reply.ok && await reply.text() === expected ?
      "Receiver confirmed this test address." : "Receiver check failed.";
  } catch {
    output.textContent = "Could not check the local receiver.";
  }
}
document.getElementById("readMarker").onclick = () => checkMarker(false);
document.getElementById("sendMarker").onclick = () => checkMarker(true);
document.getElementById("readAudio").onclick = () => {
  const samples = new AudioBuffer({numberOfChannels:1, length:16, sampleRate:44100}).getChannelData(0);
  document.getElementById("audioResult").textContent = "Read " + samples.length + " silent samples locally.";
};
document.getElementById("sendExample").onclick = async () => {
  if (location.hostname !== "localhost") return;
  const value = document.getElementById("demoEmail").value;
  if (value !== "trace-example@test.invalid") return;
  const answer = await fetch('/delivery?probe=' + encodeURIComponent(value),
    {cache:'no-store', credentials:'omit', redirect:'error', referrerPolicy:'no-referrer'});
  document.getElementById("deliveryResult").textContent = await answer.text();
};
document.getElementById("testEmail").onclick = async () => {
  void document.getElementById("demoEmail").value;
  const counter = await fetch('/hits', {cache:'no-store'});
  document.getElementById("testResult").textContent = 'Image arrivals: ' + await counter.text();
};
const result = document.querySelector('#result')
const button = document.querySelector('#request')
const pair = document.querySelector('#pair')
const redirect = document.querySelector('#redirect')
let reads = 0, attempts = 0
function readDrawing() {
  const drawing = document.createElement('canvas')
  drawing.getContext('2d').fillRect(1, 1, 2, 2)
  drawing.toDataURL()
  document.querySelector('#reads').textContent = 'Canvas reads: ' + ++reads
}
document.querySelector('#read').onclick = readDrawing
readDrawing()
function imageRequest(host = '127.0.0.1', path = 'pixel.png') {
  return new Promise(resolve => {
    const image = new Image()
    image.onload = image.onerror = event => resolve(event.type === 'load')
    image.src = 'http://' + host + ':' + location.port + '/' + path + '?__MARKER__=' + ++attempts
  })
}
async function request(count, path) {
  button.disabled = pair.disabled = redirect.disabled = true
  result.textContent = 'Request pending'
  const results = await Promise.all(Array.from({length: count}, () => imageRequest('127.0.0.1', path)))
  const label = results[0] ? 'image received' : 'image unavailable'
  result.textContent = count === 1 ? 'Attempt ' + attempts + ': ' + label :
    results.filter(Boolean).length + ' of 2 images received'
  button.disabled = pair.disabled = redirect.disabled = false
  return results
}
document.querySelector('#emptyPost').onclick = async () => {
  const output = document.querySelector('#postResult')
  if (location.hostname !== 'localhost') return
  try {
    await fetch('http://127.0.0.1:' + location.port + '/pixel.png', {method:'POST', mode:'no-cors', credentials:'omit'})
    output.textContent = 'Test finished. Check the POST row in the shield.'
  } catch {
    output.textContent = 'Test failed. Check the POST row in the shield.'
  }
}
button.onclick = () => request(1)
pair.onclick = () => request(2)
redirect.onclick = () => request(1, 'jump')
</script>
</html>""".replace("__MARKER__", MARKER).encode()


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def do_POST(self):
        # Keep the negative method-scope check for image grants observable.
        if urlsplit(self.path).path not in ("/probe", "/pixel.png"):
            return self.send_error(405)
        self.do_GET()

    def do_GET(self):
        host = self.headers.get("Host", "")
        port = self.server.server_port
        path = urlsplit(self.path).path
        cache_control = "no-store"
        # The Chrome runner maps only these reserved .test names to loopback.
        pages = ("localhost", "shop.test", "child.shop.test", "other.test")
        destinations = ("127.0.0.1", "media.test", "sub.media.test")
        loopback = host in {f"localhost:{port}", f"127.0.0.1:{port}"}
        if loopback and path == "/lost-reply":
            # The browser cannot infer delivery from the connection failure.
            with self.server.lock:
                self.server.lost_replies += 1
            self.close_connection = True
            return
        if loopback and path == "/nothing":
            self.send_response(204)
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            self.server.nothing.set()
            return
        if loopback and path == "/slow":
            if parse_qs(urlsplit(self.path).query).get("hold") == ["1"]:
                self.server.begin.wait(15)
            self.send_response(200)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", "2")
            self.end_headers()
            self.wfile.write(b"1")
            self.wfile.flush()
            self.server.finish.wait(15)
            self.wfile.write(b"2")
            return
        if loopback and path in ("/begin", "/finish"):
            (self.server.begin if path == "/begin" else self.server.finish).set()
            mime, data = "text/plain", b"ok"
        elif loopback and path == "/cacheable":
            mime, data = "text/html; charset=utf-8", PAGE
            cache_control = "public, max-age=600"
        elif host in {f"{name}:{port}" for name in pages} and path == "/":
            mime, data = "text/html; charset=utf-8", PAGE
        elif host == f"localhost:{port}" and path == "/delivery":
            if parse_qs(urlsplit(self.path).query) != {"probe":["trace-example@test.invalid"]}:
                return self.send_error(400)
            mime, data = "text/plain", b"Receiver confirmed the exact synthetic address."
        elif host == f"localhost:{port}" and path == "/repeat" and self.command == "GET":
            mime, data = "text/html; charset=utf-8", Path(__file__).with_name("repeat.html").read_bytes()
        elif host == f"localhost:{port}" and path == "/probe":
            # Test receiver only. Check the exact bytes independently, never log them.
            if self.command == "POST":
                length = self.headers.get("Content-Length", "")
                if not re.fullmatch(r"[0-9]{1,3}", length) or not 0 < int(length) <= 100:
                    return self.send_error(400)
                raw = self.rfile.read(int(length))
            else:
                query = parse_qs(urlsplit(self.path).query, keep_blank_values=True)
                if set(query) != {"probe"} or len(query["probe"]) != 1:
                    return self.send_error(400)
                raw = query["probe"][0].encode()
            marker = rb"te-[a-f0-9]{32}@example[.]invalid"
            if not (raw == b"counter" or re.fullmatch(marker, raw) or re.fullmatch(rb"[0-9a-f]{64}", raw)):
                if not re.fullmatch(rb"[a-zA-Z0-9+/]{68}", raw) or not re.fullmatch(marker, base64.b64decode(raw)):
                    return self.send_error(400)
            mime, data = "text/plain", hashlib.sha256(raw).hexdigest().encode()
        elif host == f"localhost:{port}" and path == "/marker":
            query = parse_qs(urlsplit(self.path).query, keep_blank_values=True)
            if (set(query) != {"probe"} or len(query["probe"]) != 1
                    or not re.fullmatch(r"te-[a-f0-9]{32}@example[.]invalid", query["probe"][0])):
                return self.send_error(400)
            # The fixture returns a digest only. The extension never sees the body.
            mime = "text/plain"
            data = hashlib.sha256(query["probe"][0].encode("ascii")).hexdigest().encode("ascii")
        elif host in {f"127.0.0.1:{port}", f"localhost:{port}"} and path == "/hits":
            with self.server.lock:
                mime, data = "text/plain", str(self.server.hits).encode()
        elif host in {f"{name}:{port}" for name in destinations} and path in ("/pixel.png", "/jump", "/target.png"):
            mime, data = "image/png", PIXEL
            if path != "/pixel.png":
                cache_control = "public, max-age=3600"
            with self.server.lock:
                self.server.hits += 1
                if self.server.verbose:
                    print(f"Image requests received: {self.server.hits}", flush=True)
        else:
            return self.send_error(404)
        if path == "/jump":
            data = b""
            self.send_response(307)
            self.send_header("Location", "/target.png?" + MARKER + "=redirect")
        else:
            self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", cache_control)
        self.end_headers()
        self.wfile.write(data)


@contextmanager
def serve(port=0, verbose=False):
    with ThreadingHTTPServer(("127.0.0.1", port), Handler) as server:
        server.nothing, server.begin, server.finish = Event(), Event(), Event()
        server.hits = server.lost_replies = 0
        server.lock = Lock()
        server.verbose = verbose
        server.url = f"http://localhost:{server.server_port}/"
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            yield server
        finally:
            server.begin.set()
            server.finish.set()
            server.shutdown()
            worker.join()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8765)
    with serve(parser.parse_args().port, verbose=True) as server:
        print(f"Open {server.url} in a browser. Press Ctrl+C here to stop.", flush=True)
        try:
            Event().wait()
        except KeyboardInterrupt:
            pass
