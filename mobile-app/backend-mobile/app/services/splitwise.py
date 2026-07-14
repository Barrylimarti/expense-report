from typing import Optional

import httpx

SPLITWISE_BASE = "https://secure.splitwise.com/api/v3.0"


async def splitwise_request(
    method: str,
    path: str,
    api_key: str,
    json_body: Optional[dict] = None,
    params: Optional[dict] = None,
) -> httpx.Response:
    headers = {
        "Authorization": f"Bearer {api_key}",
        "Content-Type": "application/json",
    }
    url = f"{SPLITWISE_BASE}{path}"
    async with httpx.AsyncClient(timeout=20.0) as client:
        if method == "GET":
            return await client.get(url, headers=headers, params=params)
        if method == "POST":
            return await client.post(url, headers=headers, json=json_body)
        raise ValueError(f"Unsupported method: {method}")
