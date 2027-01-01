from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from unittest.mock import Mock

os.environ.setdefault("QT_QPA_PLATFORM", "offscreen")
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from PyQt6.QtCore import QEventLoop, QTimer  # noqa: E402
from PyQt6.QtGui import QGuiApplication  # noqa: E402
from PyQt6.QtNetwork import QNetworkReply  # noqa: E402

from espdesktop_companion.client import CompanionClient  # noqa: E402
from espdesktop_companion.config import Config  # noqa: E402
from espdesktop_companion.ha import (  # noqa: E402
    HAEntity,
    HomeAssistantError,
    service_for,
    validate_ha_url,
)

STATES = [
    {"entity_id": "light.kitchen", "state": "on", "attributes": {"friendly_name": "Kitchen Lights"}},
    {"entity_id": "script.movie_night", "state": "off", "attributes": {"friendly_name": "Movie Night"}},
    {"entity_id": "sensor.temperature", "state": "21", "attributes": {"friendly_name": "Temperature"}},
]


class Handler(BaseHTTPRequestHandler):
    calls: list[tuple[str, dict, str | None]] = []

    def _json(self, value: object, status: int = 200) -> None:
        body = json.dumps(value).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path == "/api/states":
            self._json(STATES)
        else:
            self._json({}, 404)

    def do_POST(self) -> None:  # noqa: N802
        length = int(self.headers.get("Content-Length", "0"))
        body = json.loads(self.rfile.read(length) or b"{}")
        Handler.calls.append((self.path, body, self.headers.get("Authorization")))
        self._json([])

    def log_message(self, *_args: object) -> None:
        pass


class HomeAssistantTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.app = QGuiApplication.instance() or QGuiApplication([])
        cls.server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()
        cls.url = f"http://127.0.0.1:{cls.server.server_port}"

    @classmethod
    def tearDownClass(cls) -> None:
        cls.server.shutdown()
        cls.server.server_close()

    def setUp(self) -> None:
        Handler.calls.clear()

    def test_validate_url(self) -> None:
        self.assertEqual(validate_ha_url(self.url), self.url)
        self.assertEqual(validate_ha_url("homeassistant.local"), "http://homeassistant.local:8123")
        for value in ("", "http://example.com", "http://user:pass@192.168.0.10:8123", "http://8.8.8.8"):
            with self.subTest(value), self.assertRaises(HomeAssistantError):
                validate_ha_url(value)

    def make_client(self, token: str = "token") -> CompanionClient:
        temporary = tempfile.TemporaryDirectory()
        self.addCleanup(temporary.cleanup)
        config = Config(path=Path(temporary.name) / "config.json")
        config.ha_url = self.url
        config.ha_token = token
        config.ha_entities = [HAEntity("vacuum.floor", "Floor Vacuum", "vacuum")]
        client = CompanionClient(config)
        client.state = "connected"
        client._send = Mock()
        self.addCleanup(client._stop)
        return client

    def test_entities_and_services(self) -> None:
        client = self.make_client()
        loop = QEventLoop()
        result = []

        def receive(entities, error):
            result.append(([item["entity_id"] for item in entities], error))
            loop.quit()

        client.haEntitiesFetched.connect(receive)
        client.fetch_ha_entities(self.url, "token")
        QTimer.singleShot(3000, loop.quit)
        loop.exec()
        self.assertEqual(result, [(["light.kitchen", "script.movie_night"], "")])
        self.assertEqual(service_for("light.kitchen"), ("light", "toggle"))
        self.assertEqual(service_for("vacuum.floor"), ("vacuum", "start"))
        self.assertIsNone(service_for("sensor.temperature"))

    def test_runs_selected_entity_asynchronously(self) -> None:
        client = self.make_client()
        loop = QEventLoop()
        client._send.side_effect = lambda *_args: loop.quit()
        client._handle_action({"kind": "action", "actionId": "ha.vacuum.floor", "requestId": "r1"})
        client._send.assert_not_called()
        QTimer.singleShot(3000, loop.quit)
        loop.exec()
        client._send.assert_called_once_with({"requestId": "r1", "status": "performed"}, "action.result", "connected")
        self.assertEqual(
            Handler.calls,
            [("/api/services/vacuum/start", {"entity_id": "vacuum.floor"}, "Bearer token")],
        )

    def test_locked_or_unapproved_actions_do_not_send_requests(self) -> None:
        client = self.make_client()
        client._handle_action({"kind": "action", "actionId": "ha.vacuum.other", "requestId": "r1"})
        client._send.assert_called_once_with({"requestId": "r1", "status": "not_allowed"}, "action.result", "connected")
        client.locked = True
        client._handle_action({"kind": "action", "actionId": "ha.vacuum.floor", "requestId": "r2"})
        client._send.assert_called_with({"requestId": "r2", "status": "not_allowed"}, "action.result", "connected")
        self.assertIsNone(client._ha_action_reply)
        self.assertEqual(Handler.calls, [])

    def test_missing_token_fails(self) -> None:
        client = self.make_client(token="")
        status = Mock()
        client.statusChanged.connect(status)
        client._handle_action({"kind": "action", "actionId": "ha.vacuum.floor", "requestId": "r1"})
        client._send.assert_called_once_with({"requestId": "r1", "status": "failed"}, "action.result", "connected")
        self.assertIn("token", status.call_args.args[0].lower())

    def test_display_replies_require_json_objects(self) -> None:
        client = self.make_client()
        status, setup = Mock(), Mock()
        client.statusChanged.connect(status)
        client.haSetupFinished.connect(setup)
        for body in (b"[]", b"null"):
            with self.subTest(body=body):
                reply = Mock()
                reply.error.return_value = QNetworkReply.NetworkError.NoError
                reply.readAll.return_value = body
                client._pairing_code_reply(reply)
                status.assert_called_with("The display returned an invalid pairing response.")
                client._ha_setup_status_reply(reply, "http://display.local", None)
                setup.assert_called_with("", "", "The display returned an invalid HA setup response.")


if __name__ == "__main__":
    unittest.main()
