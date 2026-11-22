"""Rate limiting for login and password reset (backlog item 27c).

Counts requests per client IP in this process's memory, which fits the single backend process the scheduler already
requires. Behind a proxy set TRUST_PROXY_HEADERS=true, otherwise every visitor looks like the proxy and shares one limit.
"""
from fastapi import Request
from fastapi.responses import JSONResponse
from slowapi import Limiter
from slowapi.errors import RateLimitExceeded

from app.audit import client_ip
from app.config import get_settings


def _client_key(request: Request) -> str:
    return client_ip(request) or "unknown"


limiter = Limiter(key_func=_client_key, enabled=get_settings().rate_limit_enabled)
AUTH_LIMIT = get_settings().auth_rate_limit


async def too_many_requests(_: Request, __: RateLimitExceeded) -> JSONResponse:
    return JSONResponse(status_code=429, content={"detail": "Too many attempts. Please wait a minute and try again."},
                        headers={"Retry-After": "60"})
