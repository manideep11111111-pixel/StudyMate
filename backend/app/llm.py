import json
import os
import re
import ssl
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional


BACKEND_DIR = Path(__file__).resolve().parent.parent
REPO_ROOT = BACKEND_DIR.parent
DEFAULT_BASE_URL = "https://api.groq.com/openai/v1"


class LLMError(Exception):
    """Base error raised when an LLM call cannot be completed."""

    def __init__(self, message: str, status_code: int = 502):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class LLMConfigurationError(LLMError):
    """Raised when required LLM credentials or model settings are missing."""

    def __init__(self, message: str):
        super().__init__(message, status_code=503)


@dataclass(frozen=True)
class LLMConfig:
    base_url: str
    api_key: Optional[str]
    model: str
    embedding_model: Optional[str] = None
    temperature: float = 0.4

    @property
    def is_configured(self) -> bool:
        return bool(self.api_key and self.model and self.base_url)

    @property
    def provider_label(self) -> str:
        return infer_provider_label(self.base_url)


def load_env_files() -> None:
    """Load key=value pairs from .env files without overriding existing OS env vars."""
    candidates = [
        REPO_ROOT / ".env",
        REPO_ROOT / ".env.local",
        BACKEND_DIR / ".env",
        BACKEND_DIR / ".env.local",
    ]
    for env_path in candidates:
        if not env_path.is_file():
            continue
        try:
            content = env_path.read_text(encoding="utf-8")
        except OSError:
            continue

        for raw_line in content.splitlines():
            line = raw_line.strip()
            if not line or line.startswith("#"):
                continue
            if line.startswith("export "):
                line = line[len("export ") :].strip()
            if "=" not in line:
                continue
            key, val = line.split("=", 1)
            key = key.strip()
            val = val.strip()
            if not key:
                continue
            if (val.startswith('"') and val.endswith('"')) or (
                val.startswith("'") and val.endswith("'")
            ):
                val = val[1:-1]
            elif " #" in val:
                val = val.split(" #", 1)[0].strip()
            if key not in os.environ or not os.environ[key].strip():
                os.environ[key] = val


def infer_provider_label(base_url: str) -> str:
    lower = (base_url or "").lower()
    if "groq.com" in lower:
        return "Groq"
    if "openai.com" in lower:
        return "OpenAI"
    if "openrouter.ai" in lower:
        return "OpenRouter"
    if "together.xyz" in lower:
        return "Together"
    if "localhost" in lower or "127.0.0.1" in lower:
        return "Local OpenAI-Compatible"
    return "OpenAI-Compatible"


def _get_ssl_context() -> ssl.SSLContext:
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        pass
    for ca_path in ("/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt"):
        if os.path.exists(ca_path):
            return ssl.create_default_context(cafile=ca_path)
    return ssl.create_default_context()


def resolve_llm_config(
    header_base_url: Optional[str] = None,
    header_api_key: Optional[str] = None,
    header_model: Optional[str] = None,
    request_config: Optional[Dict[str, Any]] = None,
) -> LLMConfig:
    """Resolve OpenAI-compatible configuration from .env/environment and optional overrides."""
    load_env_files()
    cfg = request_config or {}

    base_url = (
        header_base_url
        or cfg.get("baseUrl")
        or os.getenv("LLM_BASE_URL")
        or os.getenv("OPENAI_BASE_URL")
        or DEFAULT_BASE_URL
    ).strip()

    api_key = (
        header_api_key
        or cfg.get("apiKey")
        or os.getenv("LLM_API_KEY")
        or os.getenv("GROQ_API_KEY")
        or os.getenv("OPENAI_API_KEY")
        or ""
    ).strip() or None

    model = (
        header_model
        or cfg.get("model")
        or os.getenv("LLM_MODEL")
        or os.getenv("GROQ_MODEL")
        or os.getenv("OPENAI_MODEL")
        or ""
    ).strip()

    embedding_model = (
        os.getenv("LLM_EMBEDDING_MODEL")
        or os.getenv("OPENAI_EMBEDDING_MODEL")
        or ""
    ).strip() or None

    try:
        temperature = float(os.getenv("LLM_TEMPERATURE", "0.4"))
    except ValueError:
        temperature = 0.4

    return LLMConfig(
        base_url=base_url.rstrip("/"),
        api_key=api_key,
        model=model,
        embedding_model=embedding_model,
        temperature=temperature,
    )


def _extract_error_detail(raw_body: str) -> str:
    if not raw_body:
        return "Empty error response from LLM provider."
    try:
        parsed = json.loads(raw_body)
        if isinstance(parsed, dict):
            err = parsed.get("error")
            if isinstance(err, dict) and err.get("message"):
                return str(err["message"])
            if parsed.get("message"):
                return str(parsed["message"])
    except Exception:
        pass
    return raw_body[:300]


def _post_json(
    url: str,
    api_key: str,
    payload: Dict[str, Any],
    timeout: int = 45,
) -> Dict[str, Any]:
    body = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {api_key}",
            "User-Agent": "StudyMate-AI/2.0",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=_get_ssl_context()) as resp:
            return json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")
        detail = _extract_error_detail(err_body)
        mapped_status = exc.code if exc.code in (400, 401, 403, 404, 429) else 502
        raise LLMError(
            f"LLM API error ({exc.code}): {detail}",
            status_code=mapped_status,
        ) from exc
    except urllib.error.URLError as exc:
        raise LLMError(
            f"Could not reach LLM endpoint ({url}): {exc.reason}",
            status_code=502,
        ) from exc
    except Exception as exc:
        raise LLMError(f"Unexpected LLM request failure: {exc}", status_code=502) from exc


def chat_completion(
    messages: List[Dict[str, Any]],
    config: LLMConfig,
    *,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
    json_mode: bool = False,
) -> str:
    """Invoke an OpenAI-compatible /chat/completions endpoint and return message content."""
    if not config.api_key:
        raise LLMConfigurationError(
            "LLM_API_KEY is not configured. Set LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL in your .env file."
        )
    if not config.model:
        raise LLMConfigurationError(
            "LLM_MODEL is not configured. Set LLM_MODEL in your .env file (e.g. llama-3.3-70b-versatile)."
        )

    url = (
        config.base_url
        if config.base_url.endswith("/chat/completions")
        else f"{config.base_url}/chat/completions"
    )

    payload: Dict[str, Any] = {
        "model": config.model,
        "messages": messages,
        "temperature": config.temperature if temperature is None else temperature,
    }
    if max_tokens is not None:
        payload["max_tokens"] = max_tokens
    if json_mode:
        payload["response_format"] = {"type": "json_object"}

    try:
        data = _post_json(url, config.api_key, payload)
    except LLMError as exc:
        # Some OpenAI-compatible providers/models reject response_format=json_object
        # or fail strict JSON validation on reasoning models.
        err_lower = exc.message.lower()
        if json_mode and exc.status_code == 400 and (
            "response_format" in err_lower
            or "json" in err_lower
            or "failed_generation" in err_lower
        ):
            payload.pop("response_format", None)
            data = _post_json(url, config.api_key, payload)
        else:
            raise

    try:
        text = data["choices"][0]["message"]["content"]
    except (KeyError, IndexError, TypeError) as exc:
        raise LLMError(
            "LLM provider returned an unexpected response structure.",
            status_code=502,
        ) from exc

    if not text or not str(text).strip():
        raise LLMError("LLM provider returned an empty response.", status_code=502)

    return str(text).strip()


def _validate_config(config: LLMConfig) -> str:
    if not config.api_key:
        raise LLMConfigurationError(
            "LLM_API_KEY is not configured. Set LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL in your .env file."
        )
    if not config.model:
        raise LLMConfigurationError(
            "LLM_MODEL is not configured. Set LLM_MODEL in your .env file (e.g. llama-3.3-70b-versatile)."
        )
    return (
        config.base_url
        if config.base_url.endswith("/chat/completions")
        else f"{config.base_url}/chat/completions"
    )


def _normalize_tool_calls(raw_calls: Any) -> List[Dict[str, Any]]:
    if not isinstance(raw_calls, list):
        return []
    normalized: List[Dict[str, Any]] = []
    for idx, call in enumerate(raw_calls):
        if not isinstance(call, dict):
            continue
        fn = call.get("function") or {}
        name = str(fn.get("name") or "").strip()
        if not name:
            continue
        normalized.append(
            {
                "id": str(call.get("id") or f"call_{idx + 1}"),
                "type": "function",
                "function": {
                    "name": name,
                    "arguments": str(fn.get("arguments") or "{}"),
                },
            }
        )
    return normalized


def chat_completion_with_tools(
    messages: List[Dict[str, Any]],
    config: LLMConfig,
    *,
    tools: Optional[List[Dict[str, Any]]] = None,
    tool_choice: Optional[Any] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
) -> Dict[str, Any]:
    """Invoke /chat/completions with optional tool schemas, returning content and tool_calls."""
    url = _validate_config(config)
    payload: Dict[str, Any] = {
        "model": config.model,
        "messages": messages,
        "temperature": config.temperature if temperature is None else temperature,
    }
    if max_tokens is not None:
        payload["max_tokens"] = max_tokens
    if tools:
        payload["tools"] = tools
        if tool_choice is not None:
            payload["tool_choice"] = tool_choice

    try:
        data = _post_json(url, config.api_key, payload)
    except LLMError as exc:
        if tools and exc.status_code == 400 and (
            "tool" in exc.message.lower() or "function" in exc.message.lower()
        ):
            payload.pop("tools", None)
            payload.pop("tool_choice", None)
            data = _post_json(url, config.api_key, payload)
        else:
            raise

    try:
        msg = data["choices"][0]["message"]
    except (KeyError, IndexError, TypeError) as exc:
        raise LLMError(
            "LLM provider returned an unexpected response structure.",
            status_code=502,
        ) from exc

    content = msg.get("content")
    tool_calls = _normalize_tool_calls(msg.get("tool_calls"))
    return {
        "content": str(content).strip() if content else "",
        "tool_calls": tool_calls,
    }


def stream_chat_completion_with_tools(
    messages: List[Dict[str, Any]],
    config: LLMConfig,
    *,
    tools: Optional[List[Dict[str, Any]]] = None,
    tool_choice: Optional[Any] = None,
    temperature: Optional[float] = None,
    max_tokens: Optional[int] = None,
    timeout: int = 90,
):
    """Stream /chat/completions SSE chunks, yielding token deltas and a final finish event."""
    url = _validate_config(config)

    def _open_stream(include_tools: bool):
        payload: Dict[str, Any] = {
            "model": config.model,
            "messages": messages,
            "temperature": config.temperature if temperature is None else temperature,
            "stream": True,
        }
        if max_tokens is not None:
            payload["max_tokens"] = max_tokens
        if include_tools and tools:
            payload["tools"] = tools
            if tool_choice is not None:
                payload["tool_choice"] = tool_choice

        req = urllib.request.Request(
            url,
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Accept": "text/event-stream, application/json",
                "Authorization": f"Bearer {config.api_key}",
                "User-Agent": "StudyMate-AI/2.0",
            },
            method="POST",
        )
        return urllib.request.urlopen(req, timeout=timeout, context=_get_ssl_context())

    try:
        resp_cm = _open_stream(include_tools=bool(tools))
    except urllib.error.HTTPError as exc:
        err_body = exc.read().decode("utf-8", errors="ignore")
        detail = _extract_error_detail(err_body)
        if tools and exc.code == 400 and (
            "tool" in detail.lower() or "function" in detail.lower()
        ):
            try:
                resp_cm = _open_stream(include_tools=False)
            except urllib.error.HTTPError as retry_exc:
                retry_body = retry_exc.read().decode("utf-8", errors="ignore")
                retry_detail = _extract_error_detail(retry_body)
                mapped = retry_exc.code if retry_exc.code in (400, 401, 403, 404, 429) else 502
                raise LLMError(f"LLM API error ({retry_exc.code}): {retry_detail}", status_code=mapped) from retry_exc
        else:
            mapped = exc.code if exc.code in (400, 401, 403, 404, 429) else 502
            raise LLMError(f"LLM API error ({exc.code}): {detail}", status_code=mapped) from exc
    except urllib.error.URLError as exc:
        raise LLMError(f"Could not reach LLM endpoint ({url}): {exc.reason}", status_code=502) from exc
    except Exception as exc:
        raise LLMError(f"Unexpected LLM request failure: {exc}", status_code=502) from exc

    full_content_parts: List[str] = []
    tool_acc: Dict[int, Dict[str, Any]] = {}

    with resp_cm as resp:
        if not hasattr(resp, "readline"):
            raw = resp.read()
            raw_text = raw.decode("utf-8", errors="ignore") if isinstance(raw, (bytes, bytearray)) else str(raw)
            parsed = json.loads(raw_text)
            msg = parsed["choices"][0]["message"]
            content = str(msg.get("content") or "")
            tool_calls = _normalize_tool_calls(msg.get("tool_calls"))
            if content:
                yield {"type": "token", "content": content}
            yield {"type": "finish", "content": content, "tool_calls": tool_calls}
            return

        first_line_checked = False
        while True:
            raw_line = resp.readline()
            if not raw_line:
                break
            line = (
                raw_line.decode("utf-8", errors="ignore")
                if isinstance(raw_line, (bytes, bytearray))
                else str(raw_line)
            ).strip()
            if not line:
                continue

            if not first_line_checked:
                first_line_checked = True
                if line.startswith("{"):
                    rest = resp.read()
                    rest_text = (
                        rest.decode("utf-8", errors="ignore")
                        if isinstance(rest, (bytes, bytearray))
                        else str(rest)
                    )
                    parsed = json.loads(line + rest_text)
                    msg = parsed["choices"][0]["message"]
                    content = str(msg.get("content") or "")
                    tool_calls = _normalize_tool_calls(msg.get("tool_calls"))
                    if content:
                        yield {"type": "token", "content": content}
                    yield {"type": "finish", "content": content, "tool_calls": tool_calls}
                    return

            if line.startswith(":"):
                continue
            if not line.startswith("data:"):
                continue
            data_str = line[5:].strip()
            if data_str == "[DONE]":
                break
            try:
                chunk = json.loads(data_str)
            except Exception:
                continue

            choices = chunk.get("choices") or []
            if not choices:
                continue
            choice = choices[0]
            delta = choice.get("delta") or {}

            if isinstance(delta.get("content"), str) and delta["content"]:
                tok = delta["content"]
                full_content_parts.append(tok)
                yield {"type": "token", "content": tok}

            if isinstance(delta.get("tool_calls"), list):
                for tc in delta["tool_calls"]:
                    if not isinstance(tc, dict):
                        continue
                    idx = int(tc.get("index", 0))
                    entry = tool_acc.setdefault(
                        idx,
                        {
                            "id": "",
                            "type": "function",
                            "function": {"name": "", "arguments": ""},
                        },
                    )
                    if tc.get("id"):
                        entry["id"] = str(tc["id"])
                    fn = tc.get("function") or {}
                    if fn.get("name"):
                        entry["function"]["name"] += str(fn["name"])
                    if fn.get("arguments"):
                        entry["function"]["arguments"] += str(fn["arguments"])

            # Support providers that send full message inside a chunk
            if not delta and isinstance(choice.get("message"), dict):
                msg = choice["message"]
                if isinstance(msg.get("content"), str) and msg["content"]:
                    full_content_parts.append(msg["content"])
                    yield {"type": "token", "content": msg["content"]}
                if isinstance(msg.get("tool_calls"), list):
                    for idx, tc in enumerate(_normalize_tool_calls(msg["tool_calls"])):
                        tool_acc[idx] = tc

    final_tool_calls: List[Dict[str, Any]] = []
    for idx in sorted(tool_acc.keys()):
        tc = tool_acc[idx]
        if tc["function"]["name"]:
            if not tc["id"]:
                tc["id"] = f"call_{idx + 1}"
            final_tool_calls.append(tc)

    yield {
        "type": "finish",
        "content": "".join(full_content_parts),
        "tool_calls": final_tool_calls,
    }


def create_embeddings(
    texts: List[str],
    config: LLMConfig,
) -> Optional[List[List[float]]]:
    """Optionally generate embeddings via /embeddings when LLM_EMBEDDING_MODEL is set."""
    clean_texts = [t[:6000] for t in texts if t and t.strip()]
    if not clean_texts or not config.api_key or not config.embedding_model:
        return None

    base = config.base_url
    if base.endswith("/chat/completions"):
        base = base[: -len("/chat/completions")]
    url = f"{base}/embeddings"

    try:
        data = _post_json(
            url,
            config.api_key,
            {"model": config.embedding_model, "input": clean_texts},
            timeout=20,
        )
        return [item["embedding"] for item in data["data"]]
    except Exception:
        return None


def extract_json_object(raw_text: Optional[str]) -> Optional[Dict[str, Any]]:
    """Extract a JSON object from raw LLM output, tolerating markdown code fences."""
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            try:
                parsed = json.loads(cleaned[start : end + 1])
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None
    return None
