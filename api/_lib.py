"""Shared logic for the snakecheck web demo Python functions.

Only the standard library is used.  The API routes take a snake base URL and
a scenario name, make every outbound request server-side, and import the
grader from the pinned snakecheck submodule.
"""

from __future__ import annotations

import glob
import http.client
import importlib.util
import ipaddress
import json
import os
import re
import socket
import ssl
import threading
import time
import urllib.parse
from dataclasses import dataclass

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SUBMODULE = os.path.join(ROOT, "snakecheck")
SNAKECHECK_FILE = os.path.join(SUBMODULE, "snakecheck.py")
SCENARIO_DIR = os.path.join(SUBMODULE, "scenarios")

HTTP_TIMEOUT_SEC = 5.0
MAX_BODY_BYTES = 64 * 1024
MAX_REQUEST_BYTES = 16 * 1024
RUN_IDLE_SECONDS = 15.0
RUNS_PER_HOUR = 30
FALLBACK_COLOR = "#99cc00"


class Rejected(Exception):
    def __init__(self, status_code, outcome, message):
        super().__init__(message)
        self.status_code = status_code
        self.outcome = outcome
        self.message = message

_snakecheck = None
_snakecheck_lock = threading.Lock()
_scenarios = None
_scenario_signature = None
_scenario_lock = threading.Lock()

_rate_lock = threading.Lock()
_rate_state = {}


def _load_snakecheck():
    global _snakecheck
    if _snakecheck is None:
        with _snakecheck_lock:
            if _snakecheck is None:
                if not os.path.isfile(SNAKECHECK_FILE):
                    raise RuntimeError(
                        "snakecheck submodule is missing; run 'git submodule update --init'"
                    )
                spec = importlib.util.spec_from_file_location(
                    "snakecheck_core", SNAKECHECK_FILE
                )
                if spec is None or spec.loader is None:
                    raise RuntimeError("could not load snakecheck.py")
                module = importlib.util.module_from_spec(spec)
                spec.loader.exec_module(module)
                _snakecheck = module
    return _snakecheck


def verify_imports():
    """Cheap deployment check used by CI before bumping the submodule."""
    core = _load_snakecheck()
    scenarios = load_scenarios()
    if not scenarios:
        raise RuntimeError("no scenarios found")
    first = next(iter(scenarios.values()))
    status, _ = core.grade_reply(first["expect"], "up", 0.0)
    completed = core.complete_payload(first["payload"])
    if "settings" not in completed["game"]["ruleset"]:
        raise RuntimeError("complete_payload did not add settings")
    return {
        "scenarios": len(scenarios),
        "grader": callable(core.grade_reply),
        "sample_status": status,
    }


def load_scenarios():
    global _scenarios, _scenario_signature
    files = sorted(glob.glob(os.path.join(SCENARIO_DIR, "*.json")))
    signature = tuple(
        (path, os.stat(path).st_mtime_ns, os.stat(path).st_size) for path in files
    )
    with _scenario_lock:
        if _scenarios is None or signature != _scenario_signature:
            loaded = {}
            for path in files:
                with open(path, encoding="utf-8") as handle:
                    scenario = json.load(handle)
                loaded[scenario["name"]] = scenario
            _scenarios = loaded
            _scenario_signature = signature
    return _scenarios


def _blocked_address(address):
    if address.version == 6 and address.ipv4_mapped is not None:
        return _blocked_address(address.ipv4_mapped)
    return (
        address.is_private
        or address.is_loopback
        or address.is_link_local
        or address.is_reserved
        or address.is_multicast
        or address.is_unspecified
        or not address.is_global
    )


@dataclass(frozen=True)
class Target:
    base_url: str
    host: str
    port: int
    addresses: tuple


def validate_snake_url(value):
    if not isinstance(value, str) or not value.strip():
        raise Rejected(400, "invalid_url", "Enter a snake URL.")
    raw = value.strip()
    try:
        parsed = urllib.parse.urlsplit(raw)
        port = parsed.port
    except ValueError:
        raise Rejected(400, "invalid_url", "That URL could not be parsed.")
    if parsed.scheme.lower() not in ("http", "https"):
        raise Rejected(400, "invalid_url", "The URL must start with http:// or https://.")
    if parsed.username is not None or parsed.password is not None:
        raise Rejected(400, "invalid_url", "URLs with embedded credentials are not allowed.")
    if not parsed.hostname:
        raise Rejected(400, "invalid_url", "The URL is missing a hostname.")
    if parsed.query or parsed.fragment:
        raise Rejected(400, "invalid_url", "Remove the query string and fragment from the snake URL.")
    if port is None:
        port = 443 if parsed.scheme.lower() == "https" else 80
    if not 1 <= port <= 65535:
        raise Rejected(400, "invalid_url", "The URL port is out of range.")

    host = parsed.hostname
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (socket.gaierror, OSError):
        raise Rejected(502, "unreachable", f"Could not resolve {host}.")

    addresses = []
    for info in infos:
        raw_ip = info[4][0].split("%", 1)[0]
        try:
            address = ipaddress.ip_address(raw_ip)
        except ValueError:
            continue
        if address not in addresses:
            addresses.append(address)
    if not addresses:
        raise Rejected(502, "unreachable", f"Could not resolve {host}.")
    for address in addresses:
        if _blocked_address(address):
            raise Rejected(
                400,
                "local_private",
                "That address is local or private, so the web demo cannot reach it.",
            )

    return Target(
        base_url=raw.rstrip("/"),
        host=host,
        port=port,
        addresses=tuple(str(address) for address in addresses),
    )


def _make_connection(target, address, timeout):
    scheme = urllib.parse.urlsplit(target.base_url).scheme.lower()
    if scheme == "https":
        connection = http.client.HTTPSConnection(
            target.host, target.port, timeout=timeout
        )
    else:
        connection = http.client.HTTPConnection(
            target.host, target.port, timeout=timeout
        )

    def create_connection(_address, timeout=None, source_address=None):
        return socket.create_connection(
            (address, target.port), timeout, source_address
        )

    # http.client still uses self.host for the Host header and for TLS SNI and
    # certificate verification, but the socket now connects to the validated IP.
    connection._create_connection = create_connection
    return connection


def _request(target, method, payload=None):
    data = None
    parsed = urllib.parse.urlsplit(target.base_url)
    scheme = parsed.scheme.lower()
    path = parsed.path or "/"
    if method == "POST":
        path = path.rstrip("/") + "/move"
    request_target = path + (("?" + parsed.query) if parsed.query else "")

    headers = {
        "Accept": "application/json",
        "User-Agent": "snakecheck-web/1.0",
        "Connection": "close",
    }
    if payload is not None:
        data = json.dumps(payload).encode("utf-8")
        headers["Content-Type"] = "application/json"

    default_port = 443 if scheme == "https" else 80
    host_header = target.host
    if ":" in host_header and not host_header.startswith("["):
        host_header = f"[{host_header}]"
    if target.port != default_port:
        host_header = f"{host_header}:{target.port}"
    headers["Host"] = host_header

    started = time.perf_counter()
    deadline = started + HTTP_TIMEOUT_SEC
    last_error = None
    last_was_timeout = False

    for address in target.addresses:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            last_was_timeout = True
            break

        connection = None
        try:
            connection = _make_connection(target, address, remaining)
            connection.connect()
        except (TimeoutError, socket.timeout) as exc:
            last_error = exc
            last_was_timeout = True
            if connection is not None:
                connection.close()
            continue
        except (ssl.SSLError, OSError, http.client.HTTPException) as exc:
            last_error = exc
            last_was_timeout = False
            if connection is not None:
                connection.close()
            continue
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            last_was_timeout = False
            if connection is not None:
                connection.close()
            continue

        try:
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError
            if connection.sock is not None:
                connection.sock.settimeout(max(0.001, remaining))
            connection.request(method, request_target, body=data, headers=headers)
            response = connection.getresponse()
            status = response.status
            elapsed_ms = (time.perf_counter() - started) * 1000.0

            if 300 <= status < 400:
                return {
                    "error": "http",
                    "status": status,
                    "reason": f"redirect not followed (HTTP {status})",
                    "elapsed_ms": elapsed_ms,
                }
            if status >= 400:
                return {
                    "error": "http",
                    "status": status,
                    "reason": f"HTTP {status}",
                    "elapsed_ms": elapsed_ms,
                }

            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError
            if connection.sock is not None:
                connection.sock.settimeout(max(0.001, remaining))
            body = response.read(MAX_BODY_BYTES + 1)
            elapsed_ms = (time.perf_counter() - started) * 1000.0
            if len(body) > MAX_BODY_BYTES:
                return {
                    "error": "body_too_large",
                    "reason": f"response body exceeded {MAX_BODY_BYTES // 1024} KB",
                    "elapsed_ms": elapsed_ms,
                }
            return {
                "status": status,
                "body": body,
                "elapsed_ms": elapsed_ms,
            }
        except (TimeoutError, socket.timeout):
            return {
                "error": "timeout",
                "reason": f"request timed out after {HTTP_TIMEOUT_SEC:.0f}s",
                "elapsed_ms": (time.perf_counter() - started) * 1000.0,
            }
        except (ssl.SSLError, OSError, http.client.HTTPException) as exc:
            return {
                "error": "connection",
                "reason": f"connection error: {exc}",
                "elapsed_ms": (time.perf_counter() - started) * 1000.0,
            }
        except Exception as exc:  # noqa: BLE001 - a broken snake must not crash the route
            return {
                "error": "request",
                "reason": f"request failed: {exc}",
                "elapsed_ms": (time.perf_counter() - started) * 1000.0,
            }
        finally:
            connection.close()

    elapsed_ms = (time.perf_counter() - started) * 1000.0
    if last_was_timeout:
        return {
            "error": "timeout",
            "reason": f"request timed out after {HTTP_TIMEOUT_SEC:.0f}s",
            "elapsed_ms": elapsed_ms,
        }
    return {
        "error": "connection",
        "reason": f"connection error: {last_error}",
        "elapsed_ms": elapsed_ms,
    }

def _derived_name(base_url, info):
    if isinstance(info.get("name"), str) and info["name"].strip():
        return info["name"].strip()
    path = urllib.parse.urlsplit(base_url).path.strip("/")
    if path:
        slug = urllib.parse.unquote(path.split("/")[-1])
        words = [part for part in re.split(r"[-_]+", slug) if part]
        if words:
            return " ".join(word[:1].upper() + word[1:] for word in words)
    host = urllib.parse.urlsplit(base_url).hostname or "snake"
    return host.split(".")[0][:1].upper() + host.split(".")[0][1:]


def _snake_info(base_url, info, warning=""):
    color = info.get("color")
    if not isinstance(color, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", color):
        color = FALLBACK_COLOR
    return {
        "name": _derived_name(base_url, info),
        "author": str(info.get("author") or ""),
        "color": color,
        "head": str(info.get("head") or "default"),
        "tail": str(info.get("tail") or "default"),
        "apiversion": str(info.get("apiversion") or "1"),
        "version": info.get("version"),
        "warning": warning,
    }


def _client_ip(handler):
    platform_forwarded = handler.headers.get("x-vercel-forwarded-for")
    if platform_forwarded:
        return platform_forwarded.split(",", 1)[0].strip()
    real_ip = handler.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()
    return handler.client_address[0]


def _rate_limit(ip):
    now = time.monotonic()
    with _rate_lock:
        state = _rate_state.setdefault(ip, {"last": 0.0, "runs": []})
        runs = [stamp for stamp in state["runs"] if now - stamp < 3600.0]
        state["runs"] = runs
        if now - state["last"] > RUN_IDLE_SECONDS:
            if len(runs) >= RUNS_PER_HOUR:
                raise Rejected(
                    429,
                    "rate_limited",
                    "Too many runs from this address. Try again later.",
                )
            runs.append(now)
        state["last"] = now


def process_snake_info(body, client_ip=None):
    if not isinstance(body, dict):
        raise Rejected(400, "invalid_request", "Expected a JSON object.")
    target = validate_snake_url(body.get("snakeUrl"))
    _rate_limit(client_ip or _client_ip_from_body_hint(body))
    response = _request(target, "GET")
    if "error" in response:
        raise Rejected(502, "snake_error", response["reason"])
    try:
        info = json.loads(response["body"].decode("utf-8"))
    except Exception:
        info = {}
    warning = ""
    if not isinstance(info, dict):
        info = {}
    if "error" not in response and not info:
        warning = "GET / answered, but it did not return Battlesnake info."
    return {
        "ok": True,
        "outcome": "info",
        "snakeUrl": target.base_url,
        "info": _snake_info(target.base_url, info, warning),
    }


def process_check(body, client_ip=None):
    if not isinstance(body, dict):
        raise Rejected(400, "invalid_request", "Expected a JSON object.")
    target = validate_snake_url(body.get("snakeUrl"))
    scenario_id = body.get("scenarioId")
    if not isinstance(scenario_id, str):
        raise Rejected(400, "invalid_request", "scenarioId must be a string.")
    scenario = load_scenarios().get(scenario_id)
    if scenario is None:
        raise Rejected(404, "unknown_scenario", f"Unknown scenario: {scenario_id}")
    _rate_limit(client_ip or _client_ip_from_body_hint(body))

    core = _load_snakecheck()
    payload = scenario["payload"]
    expect = scenario["expect"]
    result = {
        "ok": True,
        "outcome": "result",
        "scenarioId": scenario_id,
        "name": scenario.get("name", scenario_id),
        "mode": scenario.get("mode", "standard"),
        "note": scenario.get("note", ""),
        "expect": expect,
        "board": payload.get("board", {}),
        "you": payload.get("you", {}),
        "turn": payload.get("turn", 0),
        "played": None,
        "latencyMs": 0.0,
        "status": "contract",
        "verdict": "contract",
        "reason": "",
    }

    response = _request(target, "POST", core.complete_payload(payload))
    result["latencyMs"] = round(response.get("elapsed_ms", 0.0), 1)
    if "error" in response:
        result["reason"] = response["reason"]
        return result

    try:
        reply = json.loads(response["body"].decode("utf-8"))
    except Exception:
        result["reason"] = "reply is not valid JSON"
        return result
    move = reply.get("move") if isinstance(reply, dict) else None
    result["played"] = move
    status, reason = core.grade_reply(expect, move, response["elapsed_ms"])
    result["status"] = status
    result["verdict"] = status
    result["reason"] = reason
    return result


def _client_ip_from_body_hint(body):
    hint = body.get("_clientIp") if isinstance(body, dict) else None
    return hint if isinstance(hint, str) and hint else "unknown"


def process_snake_info_for_ip(body, ip):
    # The public functions use the request headers; this helper lets the local
    # development server pass its socket address through the same code path.
    return process_snake_info(body, ip)


def process_check_for_ip(body, ip):
    return process_check(body, ip)


def read_json(handler):
    try:
        length = int(handler.headers.get("Content-Length") or 0)
    except ValueError:
        raise Rejected(400, "invalid_request", "Invalid Content-Length.")
    if length > MAX_REQUEST_BYTES:
        raise Rejected(413, "invalid_request", "Request body is too large.")
    raw = handler.rfile.read(length) if length else b"{}"
    try:
        return json.loads(raw.decode("utf-8"))
    except Exception:
        raise Rejected(400, "invalid_request", "Request body is not valid JSON.")


def send_json(handler, status_code, payload):
    body = json.dumps(payload).encode("utf-8")
    handler.send_response(status_code)
    handler.send_header("Content-Type", "application/json; charset=utf-8")
    handler.send_header("Content-Length", str(len(body)))
    handler.send_header("Cache-Control", "no-store")
    handler.send_header("X-Content-Type-Options", "nosniff")
    handler.end_headers()
    handler.wfile.write(body)


def run_handler(handler, processor, use_ip=False):
    try:
        body = read_json(handler)
        if use_ip:
            result = processor(body, _client_ip(handler))
        else:
            result = processor(body)
        send_json(handler, 200, result)
    except Rejected as exc:
        send_json(
            handler,
            exc.status_code,
            {"ok": False, "outcome": exc.outcome, "message": exc.message},
        )
    except Exception as exc:  # noqa: BLE001 - return a clean API error, never crash
        send_json(
            handler,
            500,
            {
                "ok": False,
                "outcome": "server_error",
                "message": f"Unexpected server error: {exc}",
            },
        )


def handle_snake_info(handler):
    run_handler(handler, process_snake_info_for_ip, use_ip=True)


def handle_check(handler):
    run_handler(handler, process_check_for_ip, use_ip=True)
