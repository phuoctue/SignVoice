"""Server-to-server credentials must work before a stream allocates a worker."""
import os
from types import SimpleNamespace
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from ai_service.server import app,authorized


class UpstreamAuthTests(unittest.TestCase):
    def test_preflight_keeps_the_existing_origin_policy(self):
        origin='http://localhost:3000'
        with patch.dict(os.environ,{'AI_UPSTREAM_TOKEN':'a'*64}), \
                patch('ai_service.engine.Engine') as engine, \
                patch('ai_service.model_selection.resolve_selection',return_value={'model_dir':'unused'}):
            engine.return_value.info.return_value={'ready':True}
            with TestClient(app) as client:
                headers={'Origin':origin,'Access-Control-Request-Method':'POST',
                         'Access-Control-Request-Headers':'authorization,content-type'}
                allowed=client.options('/v1/compose',headers=headers)
                self.assertEqual(allowed.status_code,200)
                self.assertEqual(allowed.headers['access-control-allow-origin'],origin)
                denied=client.options('/v1/compose',headers={**headers,'Origin':'https://untrusted.invalid'})
                self.assertEqual(denied.status_code,400)
                request=client.post('/v1/compose',json={'words':['hello']},headers={'Origin':origin})
                self.assertEqual(request.status_code,401)
                self.assertEqual(request.headers['access-control-allow-origin'],origin)

    def test_non_ascii_credential_is_rejected(self):
        with patch.dict(os.environ,{'AI_UPSTREAM_TOKEN':'a'*64}):
            self.assertFalse(authorized('\u00e9'))

    def test_http_and_websocket_require_server_header_and_keep_health_minimal(self):
        token='test_upstream_secret_12345678901234567890'
        with patch.dict(os.environ,{'AI_UPSTREAM_TOKEN':token}), \
                patch('ai_service.engine.Engine') as engine, \
                patch('ai_service.model_selection.resolve_selection',return_value={'model_dir':'unused'}):
            engine.return_value.info.return_value={'ready':True,'private_metadata':'fixture'}
            engine.return_value.session.return_value=SimpleNamespace(
                worker=SimpleNamespace(on_update=None),close=lambda:None)
            with TestClient(app) as client:
                self.assertEqual(client.get('/health').json(),{'ready':True})
                for headers in ({},{'Authorization':'Bearer wrong'}):
                    self.assertEqual(client.get('/openapi.json',headers=headers).status_code,401)
                    self.assertEqual(client.post('/v1/compose',json={'words':['hello']},headers=headers).status_code,401)
                    with self.assertRaises(WebSocketDisconnect):
                        with client.websocket_connect('/v1/stream',headers=headers):
                            pass
                engine.return_value.session.assert_not_called()
                headers={'Authorization':'Bearer '+token}
                self.assertEqual(client.get('/health',headers=headers).json()['private_metadata'],'fixture')
                self.assertEqual(client.get('/openapi.json',headers=headers).status_code,200)
                with self.assertRaises(WebSocketDisconnect):
                    with client.websocket_connect('/v1/stream',headers={**headers,'Origin':'https://untrusted.invalid'}):
                        pass
                with client.websocket_connect('/v1/stream',headers=headers) as socket:
                    with client.websocket_connect('/v1/stream',headers=headers) as pending:
                        with self.assertRaises(WebSocketDisconnect) as error:
                            pending.receive_json()
                        self.assertEqual(error.exception.code,1013)
                    engine.return_value.session.assert_not_called()
                    socket.send_json({'mode':'words'})
                    self.assertEqual(socket.receive_json()['type'],'ready')
                engine.return_value.session.assert_called_once()
