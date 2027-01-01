import unittest
from unittest.mock import patch

from flask import Flask
import requests

from integrations.licensing import (
    DEFAULT_LICENSE_SERVICE_BASE_URL,
    firebase_web_config,
    check_product_entitlement,
)


class FakeCentralResponse:
    def __init__(self, status_code, payload=None, headers=None):
        self.status_code = status_code
        self._payload = payload
        self.headers = headers or {'Content-Type': 'application/json'}

    def json(self):
        return self._payload


class LicensingIntegrationTests(unittest.TestCase):
    def setUp(self):
        self.app = Flask(__name__)
        self.app.config['LICENSE_SERVICE_BASE_URL'] = DEFAULT_LICENSE_SERVICE_BASE_URL

    def test_fresh_central_decision_has_fixed_product_and_no_session_cookie(self):
        allowed = FakeCentralResponse(200, {
            'allow': True, 'product': 'device-provisioning-toolkit',
        })
        with self.app.app_context(), patch(
            'integrations.licensing.requests.post', return_value=allowed
        ) as post:
            for _ in range(40):
                self.assertEqual(check_product_entitlement('fixture-token'), 'allowed')

        self.assertEqual(post.call_count, 40)
        self.assertEqual(post.call_args.args[0],
                         DEFAULT_LICENSE_SERVICE_BASE_URL +
                         '/api/entitlements/device-provisioning-toolkit/verify')
        self.assertEqual(post.call_args.kwargs['json'], {'idToken': 'fixture-token'})
        self.assertFalse(post.call_args.kwargs['allow_redirects'])
        self.assertNotIn('cookies', post.call_args.kwargs)

    def test_revocation_is_seen_on_the_next_request(self):
        responses = [
            FakeCentralResponse(200, {'allow': True, 'product': 'device-provisioning-toolkit'}),
            FakeCentralResponse(200, {'allow': False, 'product': 'device-provisioning-toolkit',
                                      'status': 'revoked'}),
        ]
        with self.app.app_context(), patch(
            'integrations.licensing.requests.post', side_effect=responses
        ):
            self.assertEqual(check_product_entitlement('fixture-token'), 'allowed')
            self.assertEqual(check_product_entitlement('fixture-token'), 'denied')

    def test_only_literal_allow_and_exact_product_grant_access(self):
        payloads = (
            {'allow': True},
            {'allow': True, 'product': 'flowcue'},
            {'allow': 1, 'product': 'device-provisioning-toolkit'},
            {'allow': 'true', 'product': 'device-provisioning-toolkit'},
        )
        for payload in payloads:
            with self.subTest(payload=payload), self.app.app_context(), patch(
                'integrations.licensing.requests.post',
                return_value=FakeCentralResponse(200, payload)
            ):
                self.assertEqual(check_product_entitlement('fixture-token'), 'denied')

    def test_invalid_identity_denies_and_upstream_failure_is_unavailable(self):
        for status, expected in ((400, 'denied'), (401, 'denied'), (403, 'denied'),
                                 (404, 'unavailable'), (429, 'unavailable'),
                                 (500, 'unavailable'), (503, 'unavailable')):
            with self.subTest(status=status), self.app.app_context(), patch(
                'integrations.licensing.requests.post',
                return_value=FakeCentralResponse(status)
            ):
                self.assertEqual(check_product_entitlement('fixture-token'), expected)
        with self.app.app_context(), patch(
            'integrations.licensing.requests.post', side_effect=requests.Timeout('offline')
        ):
            self.assertEqual(check_product_entitlement('fixture-token'), 'unavailable')

    def test_malformed_response_is_unavailable(self):
        response = FakeCentralResponse(200, headers={'Content-Type': 'text/plain'})
        with self.app.app_context(), patch(
            'integrations.licensing.requests.post', return_value=response
        ):
            self.assertEqual(check_product_entitlement('fixture-token'), 'unavailable')

    def test_firebase_config_returns_only_browser_safe_fields(self):
        payload = {
            'apiKey': 'public-web-key', 'authDomain': 'bstudiob.firebaseapp.com',
            'projectId': 'bstudiob', 'appId': '1:123:web:abc',
            'privateKey': 'must-not-be-forwarded',
        }
        with self.app.app_context(), patch(
            'integrations.licensing.requests.get',
            return_value=FakeCentralResponse(200, payload)
        ):
            config = firebase_web_config()
        self.assertEqual(config, {key: payload[key] for key in
                                  ('apiKey', 'authDomain', 'projectId', 'appId')})
        self.assertNotIn('privateKey', config)

    def test_unapproved_host_and_invalid_token_never_reach_network(self):
        with self.app.app_context(), patch('integrations.licensing.requests.post') as post:
            self.app.config['LICENSE_SERVICE_BASE_URL'] = 'https://attacker.example'
            self.assertEqual(check_product_entitlement('fixture-token'), 'unavailable')
            self.assertEqual(check_product_entitlement('has whitespace'), 'denied')
        post.assert_not_called()


if __name__ == '__main__':
    unittest.main()
