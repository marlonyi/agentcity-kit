"""Fake AgentCity engine on 127.0.0.1 using http.server (stdlib)."""
import json
import socket
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


class FakeEngine:
    def __init__(self, decision: str = "allow", delay: float = 0.0) -> None:
        self.cut = False  # True: accept /hooks/pre-tool, then close the socket without replying
        self.events, self.pre_tool, self.decision, self.delay = [], [], decision, delay
        engine = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a):  # silence
                pass

            def _send(self, obj, status=200):
                raw = json.dumps(obj).encode()
                self.send_response(status)
                self.send_header("content-type", "application/json")
                self.send_header("content-length", str(len(raw)))
                self.end_headers()
                self.wfile.write(raw)

            def do_GET(self):
                if self.path == "/health":
                    return self._send({"ok": True, "name": "agentcity-engine", "version": "0", "specVersion": "0.1", "protocolVersion": "0.2"})
                if self.path.startswith("/lessons"):
                    return self._send([{"id": "l1", "text": "use pnpm", "score": 0.9}])
                self._send({}, 404)

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers.get("content-length", 0))) or b"null")
                if self.path == "/events":
                    batch = body if isinstance(body, list) else [body]
                    engine.events.extend(batch)
                    return self._send({"accepted": len(batch), "rejected": 0})
                if self.path == "/hooks/pre-tool":
                    engine.pre_tool.append(body)
                    if engine.cut:
                        self.close_connection = True
                        self.connection.close()
                        return None
                    if engine.delay:
                        time.sleep(engine.delay)
                    return self._send({"decision": engine.decision})
                self._send({}, 404)

        self.server = ThreadingHTTPServer(("127.0.0.1", 0), H)
        self.url = f"http://127.0.0.1:{self.server.server_address[1]}"
        threading.Thread(target=self.server.serve_forever, daemon=True).start()

    def close(self) -> None:
        self.server.shutdown()
        self.server.server_close()


def free_url() -> str:
    """A URL where nothing listens."""
    s = socket.socket()
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return f"http://127.0.0.1:{port}"
