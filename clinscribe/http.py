import httpx

from . import settings

# Shared so the audio and the prescription reuse one connection to Qwen instead of opening it every time
client = httpx.Client(verify=settings.SSL_CONTEXT, timeout=110, limits=httpx.Limits(keepalive_expiry=30))
