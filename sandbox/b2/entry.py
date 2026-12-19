"""Hosted B2 Worker; verify signed Access claims even on a reachable hostname."""
import json

import js
from pyodide.ffi import jsnull, to_js
from workers import Response, WorkerEntrypoint

from sandbox.b1.service import LocalD1
from sandbox.b2.access import AccessPolicy
from sandbox.b2.probe import Probe
from sandbox.b2.fixture import FIXTURE


def options(value):
    return to_js(value, dict_converter=js.Object.fromEntries)


async def verify_signature(issuer, kid, message, signature):
    response = await js.fetch(issuer + "/cdn-cgi/access/certs", options({
        "redirect": "manual", "signal": js.AbortSignal.timeout(5000),
    }))
    if not response.ok:
        return False
    raw = await response.text()
    if len(raw) > 65536:
        return False
    keys = [key for key in json.loads(raw)["keys"] if key.get("kid") == kid]
    if len(keys) != 1 or keys[0].get("kty") != "RSA":
        return False
    algo = "RSASSA-PKCS1-v1_5"
    subtle = js.crypto.subtle
    key = await subtle.importKey("jwk", options(keys[0]), options({"name": algo, "hash": "SHA-256"}),
                                 False, to_js(["verify"]))
    return await subtle.verify(algo, key, to_js(signature), to_js(message))


async def stream_has_data(request):
    if request.body is None or request.body is jsnull:
        return False
    # A bodyless POST may still be represented by a stream. Refuse any
    # non-terminal first read without buffering or parsing the body.
    reader = request.body.getReader()
    try:
        first = await reader.read()
        if first.done:
            return False
        await reader.cancel()
        return True
    except Exception:
        return True
    finally:
        reader.releaseLock()


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        headers = {"Cache-Control": "no-store"}
        try:
            policy = AccessPolicy(*(
                str(getattr(self.env, name, "") or "") for name in (
                    "B2_ORIGIN", "B2_ACCESS_ISSUER", "B2_ACCESS_AUD", "B2_OWNER_EMAIL"
                )
            ))
        except ValueError:
            return Response.json({"error": "not found"}, status=404, headers=headers)

        async def authorize(token):
            return await policy.accept(token, verify_signature)

        has_body_header = (request.headers.get("Transfer-Encoding") is not None
                           or request.headers.get("Content-Length") not in (None, "0"))
        probe = Probe(policy.origin, authorize, LocalD1(getattr(self.env, "DB", None)), FIXTURE)
        status, body = await probe.request(
            request.method, request.url, request.headers.get("Cf-Access-Jwt-Assertion"),
            True if has_body_header else lambda: stream_has_data(request),
        )
        return Response.json(body, status=status, headers=headers)
