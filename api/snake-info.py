# snakecheck-web: run snakecheck against any Battlesnake in the browser, live on a real board.
# Copyright (C) 2026 Davis Stanko (https://davisstanko.com)
# License: GPL-3.0-only (see LICENSE.md).
import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(__file__))

from _lib import handle_snake_info


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        handle_snake_info(self)
