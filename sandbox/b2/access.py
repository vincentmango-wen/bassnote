"""Cloudflare Access application claims; signatures use the runtime Web Crypto API."""
import base64
import json
import re
import time

_HOST = re.compile(r"https://bassnote-sandbox\.[a-z0-9-]+\.workers\.dev")
_ISSUER = re.compile(r"https://[a-z0-9-]+\.cloudflareaccess\.com")
_SEGMENT = re.compile(r"[A-Za-z0-9_-]+")
_KID = re.compile(r"[A-Za-z0-9_-]{1,128}")


def _decode(value):
    if not _SEGMENT.fullmatch(value):
        raise ValueError("invalid base64url segment")
    return base64.urlsafe_b64decode(value + "=" * (-len(value) % 4))


class AccessPolicy:
    def __init__(self, origin, issuer, audience, owner_email):
        if (not _HOST.fullmatch(origin) or not _ISSUER.fullmatch(issuer)
                or not re.fullmatch(r"[a-f0-9]{64}", audience)
                or not re.fullmatch(r"[^\s@]{1,100}@[^\s@]{1,100}", owner_email)):
            raise ValueError("invalid sandbox Access configuration")
        self.origin, self.issuer, self.audience, self.email = origin, issuer, audience, owner_email

    async def accept(self, token, verify, *, now=None):
        if not isinstance(token, str) or not 1 <= len(token) <= 8192:
            return False
        try:
            protected, payload, signature = token.split(".")
            header, claims = (json.loads(_decode(part)) for part in (protected, payload))
            signed = (protected + "." + payload).encode("ascii")
            signature = _decode(signature)
            moment = int(time.time()) if now is None else now
            audience = claims.get("aud")
            kid = header.get("kid")
            return (
                header.get("alg") == "RS256" and isinstance(kid, str) and bool(_KID.fullmatch(kid))
                and "crit" not in header and "b64" not in header
                and claims.get("iss") == self.issuer and audience == [self.audience]
                and claims.get("email") == self.email and claims.get("type") == "app"
                and isinstance(claims.get("sub"), str) and bool(claims["sub"])
                and type(claims.get("iat")) is int and type(claims.get("exp")) is int
                and claims["iat"] <= moment < claims["exp"]
                and type(claims.get("nbf", 0)) is int and claims.get("nbf", 0) <= moment
                and bool(await verify(self.issuer, kid, signed, signature))
            )
        except Exception:
            return False
