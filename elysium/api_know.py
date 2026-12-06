"""«چقدر منو می‌شناسی؟»: یکی به سؤال‌های درباره‌ی خودش جواب می‌دهد؛ همراهش حدس می‌زند و نتیجه برای جواب‌دهنده می‌آید."""
import json
import random

from flask import Blueprint, g, jsonify

from . import know, notify as nt_notify, security as sec, util
from .api_common import body, ok, to_int
from .db import one, q, run

bp = Blueprint("know", __name__, url_prefix="/api")
ROUND_LEN = 8
MAX_CUSTOM_IN_ROUND = 3


def _custom_row(c):
    return {"id": c["id"], "text": c["text"], "options": json.loads(c["options"]), "mine": c["author_id"] == g.user["id"]}


def _round_view(r, viewer_id):
    qs = json.loads(r["questions"])
    subject = r["subject_id"] == viewer_id
    done = r["status"] == "done"
    answers = json.loads(r["answers"]) if r["answers"] else None
    guesses = json.loads(r["guesses"]) if r["guesses"] else None
    out = {"id": r["id"], "status": r["status"], "subject_id": r["subject_id"], "guesser_id": r["guesser_id"], "mine_role": "subject" if subject else "guesser",
           "created_at": r["created_at"], "score": r["score"], "total": len(qs),
           "questions": [{"t": x["t"], "o": x["o"], "src": x.get("src", "pool"), "c": x.get("c")} for x in qs]}
    if (subject or done) and answers is not None:
        out["answers"] = answers
    if (not subject or done) and guesses is not None:
        out["guesses"] = guesses
    return out


def _partner_id():
    p = sec.partner_of()
    return p["id"] if p else None


@bp.get("/know")
@sec.in_space
def know_state():
    sid, me = g.user["space_id"], g.user["id"]
    rounds = q("SELECT * FROM know_rounds WHERE space_id=? ORDER BY id DESC LIMIT 30", (sid,))
    custom = q("SELECT * FROM know_custom WHERE space_id=? ORDER BY id DESC", (sid,))
    open_r = next((r for r in rounds if r["status"] != "done"), None)
    done = [r for r in rounds if r["status"] == "done"]
    avg = round(sum(r["score"] for r in done) / len(done) / ROUND_LEN * 100) if done else None
    return jsonify({"me": me, "partner": _partner_id(), "rounds": [_round_view(r, me) for r in rounds], "open": open_r["id"] if open_r else None,
                    "custom": [_custom_row(c) for c in custom], "pool_size": len(know.POOL), "round_len": ROUND_LEN, "avg": avg,
                    "asked": len({x["t"]["fa"] for r in rounds for x in json.loads(r["questions"]) if x.get("src", "pool") == "pool"}), "cats": _cats(done)})


def _cats(done):
    """درصد درست‌حدس‌زدن به تفکیک دسته (فقط دورهای تمام‌شده‌ای که دسته دارند)"""
    tot, hit = {}, {}
    for r in done:
        a, gs = json.loads(r["answers"]), json.loads(r["guesses"])
        for x, u, v in zip(json.loads(r["questions"]), a, gs):
            c = x.get("c")
            if c:
                tot[c] = tot.get(c, 0) + 1; hit[c] = hit.get(c, 0) + (u == v)
    return {c: {"n": tot[c], "pct": round(hit[c] / tot[c] * 100)} for c in tot}


def _build_questions(sid):
    customs = q("SELECT * FROM know_custom WHERE space_id=?", (sid,))
    pick_c = random.sample(list(customs), min(len(customs), MAX_CUSTOM_IN_ROUND))
    qs = [{"t": {"fa": c["text"], "en": c["text"]}, "o": {"fa": json.loads(c["options"]), "en": json.loads(c["options"])}, "src": "custom"} for c in pick_c]
    for i in _pick_pool(sid, ROUND_LEN - len(qs)):
        fa, ofa, en, oen = know.POOL[i]
        qs.append({"t": {"fa": fa, "en": en}, "o": {"fa": ofa, "en": oen}, "src": "pool", "c": know.POOL_CAT[i]})
    random.shuffle(qs)
    return qs


def _pick_pool(sid, n):
    """سؤال‌هایی که تا حالا کمتر (یا هرگز) پرسیده شده‌اند اول می‌آیند؛ تکرار فقط وقتی همه‌ی بانک مصرف شده باشد. در هر دور از یک دسته حداکثر ۲ سؤال."""
    last = {}
    for k, r in enumerate(q("SELECT questions FROM know_rounds WHERE space_id=? ORDER BY id", (sid,))):
        for x in json.loads(r["questions"]):
            if x.get("src", "pool") == "pool":
                last[x["t"]["fa"]] = k
    order = sorted(range(len(know.POOL)), key=lambda i: (last.get(know.POOL[i][0], -1), random.random()))
    chosen, per = [], {}
    for i in order:
        if len(chosen) == n:
            break
        c = know.POOL_CAT[i]
        if per.get(c, 0) < 2:
            chosen.append(i); per[c] = per.get(c, 0) + 1
    for i in order:
        if len(chosen) == n:
            break
        if i not in chosen:
            chosen.append(i)
    return chosen


@bp.post("/know/rounds")
@sec.in_space
def round_create():
    sid, me = g.user["space_id"], g.user["id"]
    p = _partner_id()
    if not p:
        return sec.err("know_no_partner", 409)
    if one("SELECT 1 FROM know_rounds WHERE space_id=? AND status!='done'", (sid,)):
        return sec.err("know_open", 409)
    if not sec.hit(f"know:{me}", 20, 3600):
        return sec.err("rate_limited", 429)
    rid = run("INSERT INTO know_rounds(space_id,subject_id,guesser_id,status,questions,created_at,updated_at) VALUES(?,?,?,?,?,?,?)",
              (sid, me, p, "answer", json.dumps(_build_questions(sid), ensure_ascii=False), util.iso(), util.iso()))
    r = one("SELECT * FROM know_rounds WHERE id=?", (rid,))
    return ok(round=_round_view(r, me))


def _round(rid):
    return one("SELECT * FROM know_rounds WHERE id=? AND space_id=?", (rid, g.user["space_id"]))


def _valid_picks(vals, qs):
    if not isinstance(vals, list) or len(vals) != len(qs):
        return False
    return all(isinstance(v, int) and 0 <= v < len(x["o"]["fa"]) for v, x in zip(vals, qs))


@bp.post("/know/rounds/<int:rid>/answer")
@sec.in_space
def round_answer(rid):
    r = _round(rid)
    if not r or r["subject_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    if r["status"] != "answer":
        return sec.err("know_bad_state", 409)
    answers = body().get("answers")
    qs = json.loads(r["questions"])
    if not _valid_picks(answers, qs):
        return sec.err("know_bad_answers")
    run("UPDATE know_rounds SET answers=?, status='guess', updated_at=? WHERE id=?", (json.dumps(answers), util.iso(), rid))
    partner = one("SELECT * FROM users WHERE id=?", (r["guesser_id"],))
    nt_notify.notify(partner, "n_know_ready", name=g.user["display_name"])
    return ok(round=_round_view(_round(rid), g.user["id"]))


@bp.post("/know/rounds/<int:rid>/guess")
@sec.in_space
def round_guess(rid):
    r = _round(rid)
    if not r or r["guesser_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    if r["status"] != "guess":
        return sec.err("know_bad_state", 409)
    guesses = body().get("guesses")
    qs = json.loads(r["questions"])
    if not _valid_picks(guesses, qs):
        return sec.err("know_bad_answers")
    answers = json.loads(r["answers"])
    score = sum(1 for a, b in zip(answers, guesses) if a == b)
    run("UPDATE know_rounds SET guesses=?, score=?, status='done', updated_at=?, done_at=? WHERE id=?",
        (json.dumps(guesses), score, util.iso(), util.iso(), rid))
    subject = one("SELECT * FROM users WHERE id=?", (r["subject_id"],))
    nt_notify.notify(subject, "n_know_done", name=g.user["display_name"], score=score, total=len(qs))
    return ok(round=_round_view(_round(rid), g.user["id"]))


@bp.delete("/know/rounds/<int:rid>")
@sec.in_space
def round_delete(rid):
    r = _round(rid)
    if not r or r["subject_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM know_rounds WHERE id=?", (rid,))
    return ok()


@bp.post("/know/custom")
@sec.in_space
def custom_create():
    d = body()
    text = util.clean(d.get("text"), 200)
    opts = [util.clean(o, 80) for o in (d.get("options") or []) if isinstance(o, str)]
    opts = [o for o in opts if o]
    if len(text) < 5 or not 2 <= len(opts) <= 4 or len(set(opts)) != len(opts):
        return sec.err("know_custom_bad")
    if not sec.hit(f"knowc:{g.user['id']}", 30, 3600):
        return sec.err("rate_limited", 429)
    cid = run("INSERT INTO know_custom(space_id,author_id,text,options,created_at) VALUES(?,?,?,?,?)",
              (g.user["space_id"], g.user["id"], text, json.dumps(opts, ensure_ascii=False), util.iso()))
    return ok(custom=_custom_row(one("SELECT * FROM know_custom WHERE id=?", (cid,))))


@bp.put("/know/custom/<int:qid>")
@sec.in_space
def custom_edit(qid):
    d = body()
    text = util.clean(d.get("text"), 200)
    opts = [util.clean(o, 80) for o in (d.get("options") or []) if isinstance(o, str)]
    opts = [o for o in opts if o]
    if len(text) < 5 or not 2 <= len(opts) <= 4 or len(set(opts)) != len(opts):
        return sec.err("know_custom_bad")
    run("UPDATE know_custom SET text=?, options=? WHERE id=? AND space_id=? AND author_id=?",
        (text, json.dumps(opts, ensure_ascii=False), qid, g.user["space_id"], g.user["id"]))
    return ok(custom=_custom_row(one("SELECT * FROM know_custom WHERE id=?", (qid,))))


@bp.delete("/know/custom/<int:cid>")
@sec.in_space
def custom_delete(cid):
    c = one("SELECT * FROM know_custom WHERE id=? AND space_id=?", (cid, g.user["space_id"]))
    if not c or c["author_id"] != g.user["id"]:
        return sec.err("not_found", 404)
    run("DELETE FROM know_custom WHERE id=?", (cid,))
    return ok()
