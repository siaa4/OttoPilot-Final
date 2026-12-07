"""Load backend/.env (KEY=value lines) without needing python-dotenv. Real env vars win."""
import os as _os

_path = _os.path.join(_os.path.dirname(__file__), "..", ".env")
if _os.path.exists(_path):
    for _line in open(_path):
        _line = _line.split("#", 1)[0].strip()
        if "=" in _line:
            _k, _v = _line.split("=", 1)
            if _v.strip():
                _os.environ.setdefault(_k.strip(), _v.strip().strip('"\''))
