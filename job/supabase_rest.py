"""A very small client for the Supabase REST API (PostgREST), standard library only."""

from __future__ import annotations

import json
import urllib.request


def _post(url: str, body: dict, headers: dict) -> dict:
    request = urllib.request.Request(
        url, data=json.dumps(body).encode(), method="POST",
        headers={**headers, "Content-Type": "application/json"},
    )
    with urllib.request.urlopen(request, timeout=60) as response:
        return json.loads(response.read() or b"{}")


def sign_in(url: str, publishable_key: str, email: str, password: str) -> str:
    """Log in as the job's own account and return its access token."""
    result = _post(
        url.rstrip("/") + "/auth/v1/token?grant_type=password",
        {"email": email, "password": password},
        {"apikey": publishable_key},
    )
    return result["access_token"]


class SupabaseRest:
    """Talks to /rest/v1 as one account, so Row Level Security applies."""

    def __init__(self, url: str, key: str, access_token: str | None = None) -> None:
        self.base = url.rstrip("/") + "/rest/v1"
        self.headers = {"apikey": key, "Content-Type": "application/json"}
        if access_token:
            self.headers["Authorization"] = f"Bearer {access_token}"
        elif key.startswith("eyJ"):
            # Legacy service_role keys are JWTs and also go in Authorization.
            self.headers["Authorization"] = f"Bearer {key}"

    def _request(self, method: str, path: str, body: object = None, extra: dict | None = None) -> object:
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(
            f"{self.base}/{path}", data=data, method=method,
            headers={**self.headers, **(extra or {})},
        )
        with urllib.request.urlopen(request, timeout=60) as response:
            raw = response.read()
        return json.loads(raw) if raw else None

    def select(self, table: str, query: str = "select=*") -> list[dict]:
        result = self._request("GET", f"{table}?{query}")
        return result if isinstance(result, list) else []

    def upsert(self, table: str, rows: list[dict], on_conflict: str) -> None:
        """Insert rows, updating the ones that already exist."""
        if rows:
            self._request("POST", f"{table}?on_conflict={on_conflict}", rows,
                          {"Prefer": "resolution=merge-duplicates,return=minimal"})

    def insert_new(self, table: str, rows: list[dict], on_conflict: str) -> None:
        """Insert rows, skipping the ones that already exist."""
        if rows:
            self._request("POST", f"{table}?on_conflict={on_conflict}", rows,
                          {"Prefer": "resolution=ignore-duplicates,return=minimal"})
