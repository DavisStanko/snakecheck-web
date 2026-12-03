#!/usr/bin/env python3
"""Run the Python API functions locally on port 3001 for `npm run dev`."""

import os
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "api"))

import _lib  # noqa: E402


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        path = self.path.split("?", 1)[0].rstrip("/")
        if path == "/api/snake-info":
            _lib.run_handler(self, _lib.process_snake_info_for_ip, use_ip=True)
        elif path == "/api/check":
            _lib.run_handler(self, _lib.process_check_for_ip, use_ip=True)
        else:
            _lib.send_json(
                self,
                404,
                {"ok": False, "outcome": "not_found", "message": "Unknown API route."},
            )

    def do_GET(self):
        if self.path.split("?", 1)[0].rstrip("/") == "/api/health":
            _lib.send_json(self, 200, {"ok": True})
        else:
            _lib.send_json(
                self,
                404,
                {"ok": False, "outcome": "not_found", "message": "Unknown API route."},
            )

    def log_message(self, fmt, *args):
        sys.stderr.write("api: " + (fmt % args) + "\n")


def main():
    port = int(os.environ.get("API_PORT", "3001"))
    server = ThreadingHTTPServer(("127.0.0.1", port), Handler)
    print(f"snakecheck API listening on http://127.0.0.1:{port}", flush=True)
    server.serve_forever()


if __name__ == "__main__":
    main()
