import re
from flask import request, jsonify

HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def body():
    d = request.get_json(silent=True)
    return d if isinstance(d, dict) else {}


def ok(**kw):
    return jsonify({"ok": True, **kw})


def to_int(v, default=None, lo=None, hi=None):
    try:
        n = int(v)
    except (TypeError, ValueError):
        return default
    if lo is not None and n < lo:
        return default
    if hi is not None and n > hi:
        return default
    return n
