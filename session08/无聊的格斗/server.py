#!/usr/bin/env python3
"""BORING FIGHT - local server and room signaling without Node.js.

Usage:
    python server.py
Then open http://127.0.0.1:8765/

Uses only the Python standard library. No pip install required.
"""

from __future__ import annotations

import json
import os
import secrets
import socket
import sys
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, urlparse

ROOT = os.path.dirname(os.path.abspath(__file__))
PORT = int(os.environ.get("PORT", "8765"))
HOST = os.environ.get("HOST", "0.0.0.0")
CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"

rooms: dict[str, dict] = {}
rooms_lock = threading.RLock()


def new_room() -> dict:
    with rooms_lock:
        code = ""
        while not code or code in rooms:
            code = "".join(secrets.choice(CODE_CHARS) for _ in range(6))
        now = int(time.time() * 1000)
        room = {
            "code": code,
            "host": secrets.token_urlsafe(18),
            "guest": None,
            "nextId": 1,
            "messages": [],
            "createdAt": now,
            "lastAt": now,
            "hostSeen": now,
            "guestSeen": 0,
        }
        rooms[code] = room
        return room


def role_of(room: dict | None, token: str | None) -> str | None:
    if not room or not token:
        return None
    if room["host"] == token:
        return "host"
    if room["guest"] == token:
        return "guest"
    return None


def push(room: dict, sender: str, target: str, payload: dict) -> dict:
    msg = {
        "id": room["nextId"],
        "from": sender,
        "to": target,
        "payload": payload,
        "at": int(time.time() * 1000),
    }
    room["nextId"] += 1
    room["messages"].append(msg)
    room["lastAt"] = int(time.time() * 1000)
    if len(room["messages"]) > 400:
        del room["messages"][:-400]
    return msg


def cleanup_rooms() -> None:
    now = int(time.time() * 1000)
    with rooms_lock:
        dead = [code for code, room in rooms.items() if now - room["lastAt"] > 90 * 60 * 1000]
        for code in dead:
            rooms.pop(code, None)


def local_urls() -> list[str]:
    urls = {f"http://127.0.0.1:{PORT}/"}
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            address = info[4][0]
            if not address.startswith("127."):
                urls.add(f"http://{address}:{PORT}/")
    except OSError:
        pass
    return sorted(urls)


class Handler(SimpleHTTPRequestHandler):
    server_version = "BoringFight/1.0"

    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT, **kwargs)

    def end_headers(self) -> None:
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt: str, *args) -> None:
        # Keep the console quiet; the browser console still shows request status.
        return

    def _json(self, status: int, data: dict) -> None:
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def _read_json(self, limit: int = 512 * 1024) -> dict:
        try:
            length = int(self.headers.get("Content-Length") or "0")
        except ValueError:
            length = 0
        if length > limit:
            raise ValueError("Request body is too large")
        raw = self.rfile.read(length) if length else b"{}"
        try:
            value = json.loads(raw.decode("utf-8") or "{}")
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise ValueError("Invalid JSON") from exc
        return value if isinstance(value, dict) else {}

    def do_GET(self) -> None:
        parsed = urlparse(self.path)
        if not parsed.path.startswith("/api/"):
            super().do_GET()
            return
        if parsed.path == "/api/health":
            with rooms_lock:
                self._json(200, {"ok": True, "game": "boring-fight", "rooms": len(rooms)})
            return
        if parsed.path == "/api/room/poll":
            params = parse_qs(parsed.query)
            code = (params.get("code", [""])[0] or "").strip().upper()
            token = params.get("token", [""])[0]
            since = int(params.get("since", ["0"])[0] or 0)
            with rooms_lock:
                room = rooms.get(code)
                role = role_of(room, token)
                if not room or not role:
                    self._json(403, {"error": "Room or credentials are no longer valid.", "closed": True})
                    return
                now = int(time.time() * 1000)
                room["lastAt"] = now
                if role == "host":
                    room["hostSeen"] = now
                else:
                    room["guestSeen"] = now
                messages = [
                    {"id": m["id"], "from": m["from"], "payload": m["payload"]}
                    for m in room["messages"]
                    if m["to"] == role and m["id"] > since
                ]
                self._json(200, {
                    "messages": messages,
                    "next": room["nextId"] - 1,
                    "peer": bool(room["guest"]) if role == "host" else bool(room["host"]),
                })
            return
        self._json(404, {"error": "Unknown API"})

    def do_POST(self) -> None:
        parsed = urlparse(self.path)
        try:
            body = self._read_json()
            if parsed.path == "/api/room/create":
                room = new_room()
                self._json(200, {"code": room["code"], "token": room["host"], "role": "host"})
                return
            if parsed.path == "/api/room/join":
                code = str(body.get("code", "")).strip().upper()
                with rooms_lock:
                    room = rooms.get(code)
                    if not room:
                        self._json(404, {"error": "Room not found or host closed it."})
                        return
                    if room["guest"]:
                        self._json(409, {"error": "Room is full. Another player has already joined."})
                        return
                    room["guest"] = secrets.token_urlsafe(18)
                    room["guestSeen"] = int(time.time() * 1000)
                    room["lastAt"] = room["guestSeen"]
                    push(room, "system", "host", {"type": "peer-joined"})
                    self._json(200, {
                        "code": room["code"],
                        "token": room["guest"],
                        "role": "guest",
                        "host": "host",
                    })
                return
            if parsed.path == "/api/room/send":
                code = str(body.get("code", "")).strip().upper()
                token = str(body.get("token", ""))
                with rooms_lock:
                    room = rooms.get(code)
                    source = role_of(room, token)
                    if not room or not source:
                        self._json(403, {"error": "Room or credentials are no longer valid."})
                        return
                    target = "host" if body.get("to") == "host" else "guest"
                    if not room[target]:
                        self._json(409, {"error": "The other player is not connected yet."})
                        return
                    msg = push(room, source, target, body.get("payload") or {})
                    self._json(200, {"ok": True, "id": msg["id"]})
                return
            if parsed.path == "/api/room/leave":
                code = str(body.get("code", "")).strip().upper()
                token = str(body.get("token", ""))
                with rooms_lock:
                    room = rooms.get(code)
                    source = role_of(room, token)
                    if not room or not source:
                        self._json(200, {"ok": True})
                        return
                    if source == "host":
                        if room["guest"]:
                            push(room, "system", "guest", {"type": "host-left"})
                        rooms.pop(code, None)
                    else:
                        room["guest"] = None
                        push(room, "system", "host", {"type": "peer-left"})
                    self._json(200, {"ok": True})
                return
            self._json(404, {"error": "Unknown API"})
        except ValueError as exc:
            self._json(400, {"error": str(exc)})
        except Exception as exc:  # Keep one bad request from killing the server.
            self._json(500, {"error": str(exc)})


def main() -> int:
    cleanup_rooms()
    try:
        server = ThreadingHTTPServer((HOST, PORT), Handler)
    except OSError as exc:
        print(f"\nCould not start: port {PORT} may be in use.\n{exc}", file=sys.stderr)
        print("Set the PORT environment variable and retry, for example:", file=sys.stderr)
        print("  set PORT=8877 && python server.py", file=sys.stderr)
        return 1
    server.daemon_threads = True
    print("")
    print("  ██ BORING FIGHT")
    print("  Python game server and room signaling are running.")
    print("")
    for url in local_urls():
        print("  → " + url)
    print("")
    print("  On the same LAN, ask your friend to open one of the LAN URLs above.")
    print("  Press Ctrl+C to stop the server.")
    print("")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nServer stopped.")
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
