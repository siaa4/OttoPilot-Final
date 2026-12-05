"""Free, fast hosted models through any OpenAI-compatible API, shaped like the Anthropic client
so loop.py doesn't change. Tool calling works, so Otto still pulls flights, places, budgets.

    OTTO_LLM=gemini   GEMINI_API_KEY=...   free key: https://aistudio.google.com/apikey
    OTTO_LLM=groq     GROQ_API_KEY=...     free key: https://console.groq.com/keys

OTTO_CLOUD_MODEL overrides the model name; OTTO_REASONING (low|medium|high) sets Gemini's thinking.
"""
import json
import os
import time
import uuid
from types import SimpleNamespace as NS

import requests

PROVIDERS = {
    "gemini": ("https://generativelanguage.googleapis.com/v1beta/openai", "GEMINI_API_KEY", "gemini-flash-lite-latest"),
    "groq": ("https://api.groq.com/openai/v1", "GROQ_API_KEY", "llama-3.3-70b-versatile"),
}

# Tried in order when the main model is overloaded.
FALLBACKS = {"gemini-flash-lite-latest": ["gemini-flash-latest"], "gemini-flash-latest": ["gemini-flash-lite-latest"]}


def _to_openai(system, messages):
    out = [{"role": "system", "content": system}]
    for m in messages:
        c = m["content"]
        if isinstance(c, str):
            out.append({"role": m["role"], "content": c})
            continue
        if m["role"] == "assistant":
            text, calls = "", []
            for b in c:
                if b.type == "text":
                    text += b.text
                elif b.type == "tool_use":
                    call = {"id": b.id, "type": "function",
                            "function": {"name": b.name, "arguments": json.dumps(dict(b.input))}}
                    # Gemini thinking models need their thought_signature echoed back.
                    if getattr(b, "extra_content", None):
                        call["extra_content"] = b.extra_content
                    calls.append(call)
            msg = {"role": "assistant", "content": text or None}
            if calls:
                msg["tool_calls"] = calls
            out.append(msg)
        else:  # list of tool_result dicts
            for r in c:
                out.append({"role": "tool", "tool_call_id": r["tool_use_id"], "content": r["content"]})
    return out


class _Messages:
    def __init__(self, provider):
        base, key_env, default_model = PROVIDERS[provider]
        self.url = base + "/chat/completions"
        self.key = os.environ.get(key_env)
        if not self.key:
            raise RuntimeError(f"Set {key_env} in backend/.env to use OTTO_LLM={provider}")
        self.model = os.environ.get("OTTO_CLOUD_MODEL", default_model)

    def create(self, system="", tools=(), messages=(), max_tokens=4096, **_):
        body = {
            "model": self.model,
            "messages": _to_openai(system, messages),
            "max_tokens": max_tokens,
            "temperature": 0.4,
        }
        # Gemini "thinks" before every reply; low keeps each step under a second.
        if "googleapis" in self.url:
            body["reasoning_effort"] = os.environ.get("OTTO_REASONING", "low")
        if tools:
            body["tools"] = [{"type": "function", "function": {
                "name": t["name"], "description": t["description"], "parameters": t["input_schema"]}} for t in tools]
        # Free tiers get busy (429/503). Retry with backoff, then try the backup model once.
        models = [self.model] + [m for m in FALLBACKS.get(self.model, []) if m != self.model]
        r = None
        for model in models:
            body["model"] = model
            for wait in (0, 1, 3, 6):
                time.sleep(wait)
                try:
                    r = requests.post(self.url, json=body, timeout=120,
                                      headers={"Authorization": f"Bearer {self.key}"})
                except requests.RequestException:
                    continue
                if r.status_code not in (429, 500, 502, 503, 504):
                    break
            if r is not None and r.ok:
                break
        if r is None or not r.ok:
            code = r.status_code if r is not None else "no response"
            raise RuntimeError(f"{body['model']} error {code}: {(r.text if r is not None else '')[:300]}")
        msg = r.json()["choices"][0]["message"]
        blocks = []
        if (msg.get("content") or "").strip():
            blocks.append(NS(type="text", text=msg["content"]))
        for call in msg.get("tool_calls") or []:
            args = call["function"].get("arguments") or "{}"
            args = json.loads(args) if isinstance(args, str) else args
            blocks.append(NS(type="tool_use", id=call.get("id") or "t_" + uuid.uuid4().hex[:8],
                             name=call["function"]["name"], input=args,
                             extra_content=call.get("extra_content")))
        stop = "tool_use" if any(b.type == "tool_use" for b in blocks) else "end_turn"
        return NS(stop_reason=stop, content=blocks or [NS(type="text", text="")])


class CloudClient:
    def __init__(self, provider):
        self.messages = _Messages(provider)
