import io
import re
import secrets
import shutil
from pathlib import Path

from .config import Config
from . import util

try:
    from PIL import Image, ImageOps
except Exception:      # Pillow اختیاری است
    Image = ImageOps = None

NAME_RE = re.compile(r"^[a-f0-9]{32}(_t)?\.[a-z0-9]{2,4}$")


class UploadError(Exception):
    def __init__(self, code):
        self.code = code


def space_dir(space_id):
    d = Config.UPLOAD_DIR / str(int(space_id))
    d.mkdir(parents=True, exist_ok=True)
    return d


def abs_path(space_id, name):
    if not NAME_RE.match(name or ""):
        return None
    p = (Config.UPLOAD_DIR / str(int(space_id)) / name)
    return p if p.is_file() else None


def read_limited(stream, limit):
    buf = bytearray()
    while True:
        chunk = stream.read(1 << 16)
        if not chunk:
            break
        buf += chunk
        if len(buf) > limit:
            raise UploadError("too_big")
    if not buf:
        raise UploadError("empty_file")
    return bytes(buf)


def _process_photo(data, mime, ext, max_side=2400):
    """حذف EXIF/GPS و کوچک‌کردن؛ برای GIF/نبودن Pillow دست‌نخورده می‌ماند.
    برمی‌گرداند (data, mime, ext, thumb_bytes, thumb_ext)؛ بندانگشتی WebP است (در صورت پشتیبانی Pillow) وگرنه JPEG."""
    if Image is None or ext == "gif":
        return data, mime, ext, None, "jpg"
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
        im = ImageOps.exif_transpose(im)
        has_alpha = im.mode in ("RGBA", "LA", "P")
        thumb = im.copy()
        thumb.thumbnail((520, 520))
        thumb = thumb.convert("RGB")
        tb = io.BytesIO()
        try:
            thumb.save(tb, "WEBP", quality=76, method=4)
            thumb_ext = "webp"
        except Exception:
            tb = io.BytesIO()
            thumb.save(tb, "JPEG", quality=78)
            thumb_ext = "jpg"
        im.thumbnail((max_side, max_side))
        out = io.BytesIO()
        if has_alpha and ext == "png":
            im.save(out, "PNG", optimize=True)
            return out.getvalue(), "image/png", "png", tb.getvalue(), thumb_ext
        im.convert("RGB").save(out, "JPEG", quality=88, optimize=True)
        return out.getvalue(), "image/jpeg", "jpg", tb.getvalue(), thumb_ext
    except Exception:
        raise UploadError("bad_file")


def save_bytes(space_id, data, allowed, limit_key=None):
    """allowed: مجموعه‌ای از 'photo','video','audio'. برمی‌گرداند dict(file,thumb,mime,size,kind)"""
    s = util.sniff(data[:32])
    if not s:
        raise UploadError("bad_file")
    kind, mime, ext = s
    if kind == "webm":                       # ضبط صدای مرورگر یا ویدیو
        kind = "audio" if ("audio" in allowed and "video" not in allowed) else "video"
        mime = "audio/webm" if kind == "audio" else "video/webm"
    if kind == "video" and allowed == {"audio"} and ext in ("mp4", "mov"):   # ضبط صدای Safari
        kind, mime, ext = "audio", "audio/mp4", "m4a"
    if kind not in allowed:
        raise UploadError("bad_file")
    limit = Config.LIMITS[limit_key or kind]
    if len(data) > limit:
        raise UploadError("too_big")
    from . import ops
    if ops.storage_full(len(data)):                  # سهمیه‌ی دیسک پر است؛ آپلود را رد می‌کنیم تا دیتابیس هرگز بی‌جا نماند
        raise UploadError("storage_full")
    thumb_bytes, thumb_ext = None, "jpg"
    if kind == "photo":
        data, mime, ext, thumb_bytes, thumb_ext = _process_photo(data, mime, ext)
    base = secrets.token_hex(16)
    d = space_dir(space_id)
    (d / f"{base}.{ext}").write_bytes(data)
    ops.note_written(len(data))
    thumb = None
    if thumb_bytes:
        (d / f"{base}_t.{thumb_ext}").write_bytes(thumb_bytes)
        ops.note_written(len(thumb_bytes))
        thumb = f"{base}_t.{thumb_ext}"
    return {"file": f"{base}.{ext}", "thumb": thumb, "mime": mime, "size": len(data), "kind": kind}


def save_upload(space_id, fs, allowed, limit_key=None):
    data = read_limited(fs.stream, Config.LIMITS[limit_key or max(allowed, key=lambda k: Config.LIMITS[k])] + 1)
    return save_bytes(space_id, data, allowed, limit_key)


def avatar_data_uri(fs):
    """آواتار به‌صورت data-URI کوچک در دیتابیس نگه داشته می‌شود (نیازی به مسیر فایل نیست)."""
    return avatar_from_bytes(read_limited(fs.stream, Config.LIMITS["avatar"]))


def avatar_from_bytes(data):
    if Image is None:
        raise UploadError("unsupported")
    s = util.sniff(data[:32])
    if not s or s[0] != "photo":
        raise UploadError("bad_file")
    try:
        im = Image.open(io.BytesIO(data))
        im.load()
        im = ImageOps.fit(ImageOps.exif_transpose(im).convert("RGB"), (256, 256))
        out = io.BytesIO()
        im.save(out, "JPEG", quality=84)
    except Exception:
        raise UploadError("bad_file")
    import base64
    return "data:image/jpeg;base64," + base64.b64encode(out.getvalue()).decode()


def delete_files(space_id, *names):
    for n in names:
        if n and NAME_RE.match(n):
            try:
                (Config.UPLOAD_DIR / str(int(space_id)) / n).unlink()
            except OSError:
                pass


def purge_space(space_id):
    shutil.rmtree(Config.UPLOAD_DIR / str(int(space_id)), ignore_errors=True)
