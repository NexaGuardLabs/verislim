import json
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from verislim_client import VeriSlimClient


class _MockVeriSlimHandler(BaseHTTPRequestHandler):
    requests: list[dict] = []

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        payload = json.loads(self.rfile.read(length).decode("utf-8"))
        _MockVeriSlimHandler.requests.append(
            {
                "method": "POST",
                "path": self.path,
                "auth": self.headers.get("Authorization"),
                "payload": payload,
            }
        )
        if self.path == "/v1/cli/compress":
            self._send(200, {"slimOutput": "ERROR failed", "savedTokens": 42})
        elif self.path == "/v1/toon/encode":
            self._send(200, {"toon": "cols: a|b\n1|2", "savedTokens": 10})
        elif self.path == "/v1/sandbox/store":
            self._send(200, {"handleId": "sb_abc123", "lineCount": 50})
        elif self.path == "/v1/sandbox/query":
            self._send(200, {"handleId": payload["handleId"], "matches": [{"lineNo": 3, "content": "ERROR"}]})
        else:
            self._send(404, {"error": "not found"})

    def do_GET(self) -> None:
        _MockVeriSlimHandler.requests.append(
            {"method": "GET", "path": self.path, "auth": self.headers.get("Authorization")}
        )
        self._send(200, {"status": "ok"})

    def _send(self, code: int, body: dict) -> None:
        encoded = json.dumps(body).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.end_headers()
        self.wfile.write(encoded)

    def log_message(self, format: str, *args: object) -> None:
        return


class VeriSlimClientTests(unittest.TestCase):
    def test_compress_toon_sandbox_and_auth(self) -> None:
        _MockVeriSlimHandler.requests = []
        server = ThreadingHTTPServer(("127.0.0.1", 0), _MockVeriSlimHandler)
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        try:
            port = server.server_address[1]
            client = VeriSlimClient(base_url=f"http://127.0.0.1:{port}", api_key="slim-secret")

            self.assertEqual(client.health()["status"], "ok")
            self.assertEqual(client.compress_cli("npm test", "raw")["savedTokens"], 42)
            self.assertIn("cols: a|b", client.encode_toon([{"a": 1, "b": 2}])["toon"])
            sb = client.sandbox_store("npm test", "line1\nERROR")
            self.assertEqual(sb["handleId"], "sb_abc123")
            q = client.sandbox_query(sb["handleId"], "ERROR")
            self.assertEqual(len(q["matches"]), 1)

            for req in _MockVeriSlimHandler.requests:
                self.assertEqual(req["auth"], "Bearer slim-secret")
        finally:
            server.shutdown()
            server.server_close()


if __name__ == "__main__":
    unittest.main()
