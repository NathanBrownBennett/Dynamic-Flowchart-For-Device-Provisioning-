"""Fail-closed integration with the central BStudioB Product License Manager."""

from urllib.parse import urlsplit

import requests
from flask import current_app


PRODUCT_KEY = 'device-provisioning-toolkit'
DEFAULT_LICENSE_SERVICE_BASE_URL = (
    'https://product-license-manager-staging.nathan-e53.workers.dev'
)
LICENSE_SERVICE_ALLOWED_HOSTS = {
    'product-license-manager-staging.nathan-e53.workers.dev',
}
REQUEST_TIMEOUT = (3.05, 8)
MAX_FIREBASE_ID_TOKEN_LENGTH = 16384


class LicenseServiceUnavailable(Exception):
    """The central service could not provide a trustworthy decision."""


def _service_base_url(value):
    parsed = urlsplit(str(value or '').strip())
    if (parsed.scheme != 'https' or parsed.hostname not in LICENSE_SERVICE_ALLOWED_HOSTS or
            parsed.username or parsed.password or parsed.port or parsed.path not in ('', '/') or
            parsed.query or parsed.fragment):
        raise LicenseServiceUnavailable('licensing service URL is not approved')
    return f'https://{parsed.hostname}'


def check_product_entitlement(firebase_id_token, service_base_url=None):
    """Require a fresh central decision for the verified Firebase identity."""
    token = str(firebase_id_token or '').strip()
    if not token or len(token) > MAX_FIREBASE_ID_TOKEN_LENGTH or any(ch.isspace() for ch in token):
        return 'denied'

    try:
        base_url = _service_base_url(
            service_base_url or current_app.config.get(
                'LICENSE_SERVICE_BASE_URL', DEFAULT_LICENSE_SERVICE_BASE_URL
            )
        )
        entitlement_response = requests.post(
            f'{base_url}/api/entitlements/{PRODUCT_KEY}/verify',
            headers={'Accept': 'application/json', 'Content-Type': 'application/json'},
            json={'idToken': token},
            timeout=REQUEST_TIMEOUT,
            allow_redirects=False,
        )
    except (requests.RequestException, LicenseServiceUnavailable, ValueError):
        return 'unavailable'

    if entitlement_response.status_code in (400, 401, 403):
        return 'denied'
    if entitlement_response.status_code != 200:
        return 'unavailable'
    content_type = entitlement_response.headers.get('Content-Type', '')
    if content_type.lower().split(';', 1)[0].strip() != 'application/json':
        return 'unavailable'
    try:
        result = entitlement_response.json()
    except ValueError:
        return 'unavailable'
    if not isinstance(result, dict):
        return 'unavailable'
    if result.get('product') != PRODUCT_KEY:
        return 'denied'
    return 'allowed' if result.get('allow') is True else 'denied'


def firebase_web_config(service_base_url=None):
    """Return only validated, browser-safe Firebase fields from the central service."""
    try:
        base_url = _service_base_url(
            service_base_url or current_app.config.get(
                'LICENSE_SERVICE_BASE_URL', DEFAULT_LICENSE_SERVICE_BASE_URL
            )
        )
        response = requests.get(
            f'{base_url}/api/auth/config',
            headers={'Accept': 'application/json'},
            timeout=REQUEST_TIMEOUT,
            allow_redirects=False,
        )
    except (requests.RequestException, LicenseServiceUnavailable, ValueError):
        return None
    if response.status_code != 200:
        return None
    try:
        result = response.json()
    except ValueError:
        return None
    if not isinstance(result, dict):
        return None

    fields = ('apiKey', 'authDomain', 'projectId', 'appId')
    config = {key: result.get(key) for key in fields}
    if any(not isinstance(value, str) or not value.strip() or len(value) > 512 or
           any(ord(char) < 32 for char in value) for value in config.values()):
        return None
    return config
