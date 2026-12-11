#!/usr/bin/env python3
"""Local preview server with HTTP byte-range support.

Python's stock http.server replies 200 to Range requests. Browsers need 206
Partial Content to seek inside the narration WAV, so use this instead:
    python3 serve_range.py 8099
"""
import argparse
import mimetypes
import os
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

mimetypes.add_type("text/javascript", ".js")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("audio/wav", ".wav")
mimetypes.add_type("font/ttf", ".ttf")

RANGE_RE = re.compile(r"^bytes=(\d*)-(\d*)$")


class RangeHandler(SimpleHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _serve(self, head_only=False):
        path = self.translate_path(self.path.split("?", 1)[0])
        if os.path.isdir(path):
            index = os.path.join(path, "index.html")
            if os.path.isfile(index):
                path = index
            else:
                if head_only:
                    return SimpleHTTPRequestHandler.do_HEAD(self)
                return SimpleHTTPRequestHandler.do_GET(self)

        if not os.path.isfile(path):
            self.send_error(404, "File not found")
            return

        size = os.path.getsize(path)
        ctype = self.guess_type(path) or "application/octet-stream"
        range_header = self.headers.get("Range")
        start, end = 0, size - 1
        partial = False

        if range_header:
            match = RANGE_RE.match(range_header.strip())
            if match:
                first, last = match.groups()
                if first == "" and last != "":
                    start = max(0, size - int(last))
                elif first != "":
                    start = int(first)
                if last != "":
                    end = min(int(last), size - 1)
                if start >= size or start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.send_header("Content-Length", "0")
                    self.end_headers()
                    return
                partial = True

        length = end - start + 1
        self.send_response(206 if partial else 200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(length))
        self.send_header("Cache-Control", "no-cache")
        if partial:
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        self.end_headers()

        if head_only:
            return

        with open(path, "rb") as handle:
            handle.seek(start)
            remaining = length
            while remaining > 0:
                chunk = handle.read(min(64 * 1024, remaining))
                if not chunk:
                    break
                self.wfile.write(chunk)
                remaining -= len(chunk)

    def do_GET(self):
        self._serve(False)

    def do_HEAD(self):
        self._serve(True)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("port", nargs="?", type=int, default=8099)
    args = parser.parse_args()
    server = ThreadingHTTPServer(("0.0.0.0", args.port), RangeHandler)
    print(f"Serving with byte ranges on http://localhost:{args.port}/")
    server.serve_forever()


if __name__ == "__main__":
    main()
