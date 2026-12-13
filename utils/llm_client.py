import json
import os
import re
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


class LLMError(Exception):
    """Raised when the configured provider cannot generate a response."""


class LLMJSONError(LLMError):
    """Raised when the provider returns invalid JSON."""


def call_llm(system_prompt: str, user_prompt: str, temperature: float = 0.3,
             max_tokens: int = 2000) -> str:
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise LLMError("GEMINI_API_KEY is not configured.")
    model = os.getenv("GEMINI_MODEL", "gemini-3.5-flash-lite")
    if not re.fullmatch(r"gemini-[a-z0-9.-]+", model):
        raise LLMError("GEMINI_MODEL is invalid.")

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
        "generationConfig": {
            "temperature": temperature,
            "maxOutputTokens": max_tokens,
            "thinkingConfig": {"thinkingLevel": "minimal"},
        },
    }
    request = Request(
        f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent",
        data=json.dumps(payload).encode("utf-8"),
        headers={"x-goog-api-key": key, "Content-Type": "application/json"},
    )
    for attempt in range(3):
        try:
            with urlopen(request, timeout=25) as response:
                result = json.load(response)
            candidates = result.get("candidates") or []
            parts = candidates[0].get("content", {}).get("parts", []) if candidates else []
            text = "".join(p.get("text", "") for p in parts if not p.get("thought")).strip()
            if not text:
                raise LLMError("Gemini returned no answer.")
            return text
        except HTTPError as exc:
            if exc.code not in (429, 500, 502, 503, 504) or attempt == 2:
                raise LLMError(f"Gemini API returned HTTP {exc.code}.") from None
        except (URLError, TimeoutError):
            if attempt == 2:
                raise LLMError("Gemini API connection failed.") from None
        time.sleep(2 ** attempt)


def call_llm_json(system_prompt: str, user_prompt: str, temperature: float = 0.1,
                  max_tokens: int = 3000) -> dict | list:
    answer = call_llm(system_prompt, user_prompt, temperature, max_tokens).strip()
    fenced = re.search(r"```(?:json)?\s*(.*?)```", answer, re.IGNORECASE | re.DOTALL)
    if fenced:
        answer = fenced.group(1)
    decoder = json.JSONDecoder()
    for match in re.finditer(r"[{\[]", answer):
        try:
            result, _ = decoder.raw_decode(answer[match.start():])
            return result
        except json.JSONDecodeError:
            continue
    raise LLMJSONError("Gemini did not return a JSON object or array.")
