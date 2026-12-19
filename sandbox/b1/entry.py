"""Cloudflare Python Worker bridge. Start only through the local B1 runner."""
from workers import Response, WorkerEntrypoint

from sandbox.b1.service import LocalD1, SandboxService, is_loopback


class Default(WorkerEntrypoint):
    async def fetch(self, request):
        enabled = str(getattr(self.env, "BASSNOTE_LOCAL_ONLY", "")) == "1"
        if not enabled or not is_loopback(request.url):
            return Response.json({"error": "local sandbox only"}, status=404)
        body = await request.text() if request.method == "POST" else ""
        service = SandboxService(LocalD1(self.env.DB), enabled=True)
        status, payload = await service.request(request.method, request.url, body)
        return Response.json(payload, status=status)
