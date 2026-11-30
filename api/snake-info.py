import os
import sys
from http.server import BaseHTTPRequestHandler

sys.path.insert(0, os.path.dirname(__file__))

from _lib import handle_snake_info


class handler(BaseHTTPRequestHandler):
    def do_POST(self):
        handle_snake_info(self)
