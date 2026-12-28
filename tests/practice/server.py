"""Optional, self-contained recovery exercises for the Stage 8 desktop checks."""
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

HERE = Path(__file__).parent
# pattern.webm is a generated one-second colour chart. Recreate it with
# ffmpeg -f lavfi -i testsrc2=size=160x90:rate=12:duration=1 -an -c:v libvpx -b:v 96k pattern.webm


class Local(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass

    def reply(self, data, kind="text/plain"):
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", f"http://localhost:{self.server.server_port}")
        self.end_headers()
        self.wfile.write(data)

    def local(self, name):
        return self.headers.get("Host") == f"{name}:{self.server.server_port}"

    def do_GET(self):
        path = urlsplit(self.path).path
        if self.local("localhost") and path == "/":
            return self.reply((HERE / "page.html").read_bytes(), "text/html; charset=utf-8")
        if self.local("localhost") and path == "/local":
            return self.reply(b"alive")
        if self.local("127.0.0.1") and path == "/restore":
            return self.reply(self.server.draft)
        if self.local("127.0.0.1") and path == "/local.webm":
            return self.reply((HERE / "pattern.webm").read_bytes(), "video/webm")
        self.send_error(404)

    def do_POST(self):
        if not self.local("127.0.0.1") or self.headers.get("Origin") != f"http://localhost:{self.server.server_port}":
            return self.send_error(403)
        length = self.headers.get("Content-Length", "")
        if not length.isascii() or not length.isdigit() or len(length) > 2:
            return self.send_error(400)
        data = self.rfile.read(int(length))
        path = urlsplit(self.path).path
        if path == "/signin" and data == b"demo":
            return self.reply(b"signed in")
        if path == "/checkout" and data == b"3 x 7":
            return self.reply(b"ordered 21")
        if path == "/editor" and data in (b"Sample draft 0", b"Sample draft 1"):
            self.server.draft = data
            return self.reply(b"saved")
        self.send_error(400)


if __name__ == "__main__":
    with ThreadingHTTPServer(("127.0.0.1", 8766), Local) as server:
        server.draft = b""
        print("Open http://localhost:8766/ in the disposable browser. Ctrl+C to stop.", flush=True)
        try:
            server.serve_forever()
        except KeyboardInterrupt:
            pass
