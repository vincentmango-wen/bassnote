import base64
import json
import unittest

from sandbox.b2.access import AccessPolicy

ISSUER = "https://bassnote.cloudflareaccess.com"
AUD = "a" * 64
EMAIL = "owner@example.test"
ORIGIN = "https://bassnote-sandbox.bassnote.workers.dev"
NOW = 1800000000


def token(**claims):
    def enc(value):
        return base64.urlsafe_b64encode(json.dumps(value).encode()).decode().rstrip("=")
    return ".".join((enc({"alg": "RS256", "kid": "key-1"}), enc({
        "iss": ISSUER, "aud": [AUD], "email": EMAIL, "sub": "test-user",
        "iat": NOW - 30, "exp": NOW + 60, "type": "app", **claims,
    }), "c2ln"))


class AccessTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self):
        self.calls = []

        async def verify(*details):
            self.calls.append(details)
            return True

        self.policy = AccessPolicy(ORIGIN, ISSUER, AUD, EMAIL)
        self.verify = verify

    async def test_valid_claims_require_signature_verification(self):
        self.assertTrue(await self.policy.accept(token(), self.verify, now=NOW))
        self.assertEqual(len(self.calls), 1)
        self.assertEqual(self.calls[0][:2], (ISSUER, "key-1"))

        async def invalid(*_):
            return False

        self.assertFalse(await self.policy.accept(token(), invalid, now=NOW))

    async def test_wrong_claims_do_not_call_verifier(self):
        for change in [
            {"iss": ISSUER + ".invalid"}, {"aud": ["wrong"]}, {"email": "unknown@example.test"},
            {"exp": NOW}, {"iat": NOW + 1}, {"type": "org"}, {"nbf": NOW + 1},
        ]:
            self.assertFalse(await self.policy.accept(token(**change), self.verify, now=NOW))
        self.assertFalse(self.calls)

    async def test_configuration_and_verifier_errors_fail_closed(self):
        with self.assertRaises(ValueError):
            AccessPolicy(ORIGIN + "/", "https://wrong.example", AUD, EMAIL)

        async def unavailable(*_):
            raise RuntimeError("network unavailable")

        self.assertFalse(await self.policy.accept(token(), unavailable, now=NOW))
