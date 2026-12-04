"""Free local model via Ollama, shaped like the Anthropic client so loop.py doesn't change.

    ollama pull qwen3:4b-instruct      # once
    ollama serve                       # keep running

Pick it with OTTO_LLM=ollama (the default when there's no ANTHROPIC_API_KEY).
OTTO_LOCAL_MODEL picks the model (default qwen3:4b-instruct). Bigger = smarter + slower.
"""
import json
import os
import uuid
from types import SimpleNamespace as NS

import requests

HOST = os.environ.get("OLLAMA_HOST", "http://localhost:11434")
MODEL = os.environ.get("OTTO_LOCAL_MODEL", "qwen3:4b-instruct")


def _to_ollama(system, messages):
    out = [{"role": "system", "content": system}]
    names = {}  # tool_use_id -> tool name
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
                    names[b.id] = b.name
                    calls.append({"function": {"name": b.name, "arguments": dict(b.input)}})
            out.append({"role": "assistant", "content": text, **({"tool_calls": calls} if calls else {})})
        else:  # list of tool_result dicts
            for r in c:
                out.append({"role": "tool", "content": r["content"], "tool_name": names.get(r["tool_use_id"], "")})
    return out


class _Messages:
    def create(self, system="", tools=(), messages=(), max_tokens=4096, **_):
        body = {
            "model": MODEL, "stream": False,
            "messages": _to_ollama(system, messages),
            "tools": [{"type": "function", "function": {"name": t["name"], "description": t["description"],
                                                        "parameters": t["input_schema"]}} for t in tools],
            "options": {"num_ctx": 16384, "num_predict": max_tokens, "temperature": 0.4},
        }
        r = requests.post(f"{HOST}/api/chat", json=body, timeout=600)
        r.raise_for_status()
        msg = r.json()["message"]
        blocks = []
        if msg.get("content", "").strip():
            blocks.append(NS(type="text", text=msg["content"]))
        for call in msg.get("tool_calls") or []:
            args = call["function"].get("arguments") or {}
            if isinstance(args, str):
                args = json.loads(args or "{}")
            blocks.append(NS(type="tool_use", id="t_" + uuid.uuid4().hex[:8], name=call["function"]["name"], input=args))
        stop = "tool_use" if any(b.type == "tool_use" for b in blocks) else "end_turn"
        return NS(stop_reason=stop, content=blocks or [NS(type="text", text="")])


class OllamaClient:
    def __init__(self):
        self.messages = _Messages()
