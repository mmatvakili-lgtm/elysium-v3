# Load test: python tools/loadtest.py PAIRS ROUNDS CONCURRENCY  (server with ELYSIUM_TRUST_PROXY=1 on 127.0.0.1:5055, fresh data dir)
import requests, threading, time, random, collections, sys, json
N = int(sys.argv[1]) if len(sys.argv) > 1 else 200   # pairs
ROUNDS = int(sys.argv[2]) if len(sys.argv) > 2 else 6
import base64
PNG = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==")
PFX = "r%d_" % (int(time.time()) % 100000)
B = "http://127.0.0.1:5055"
PW = "Str0ng-Passw0rd!x"
lat = collections.defaultdict(list); codes = collections.Counter(); errs = collections.Counter(); samples = {}
lock = threading.Lock()
def rec(name, r, dt):
    with lock:
        lat[name].append(dt); codes[(name, r.status_code)] += 1
        if r.status_code >= 400 and (name, r.status_code) not in samples: samples[(name, r.status_code)] = r.text[:160]
class U:
    def __init__(s, name, ip):
        s.n = name; s.s = requests.Session(); s.ip = ip; s.csrf = ""
    def call(s, m, path, j=None, tag=None, **kw):
        h = {"X-Forwarded-For": s.ip, "X-CSRF-Token": s.csrf}
        t = time.time()
        try:
            r = s.s.request(m, B + path, json=j, headers=h, timeout=60, **kw)
        except Exception as e:
            with lock: errs[str(e)[:60]] += 1
            return None
        rec(tag or f"{m} {path.split('?')[0]}", r, time.time() - t)
        return r
def run_pair(i):
    ip = f"10.{i//250}.{i%250}.{random.randint(1,250)}"
    a, b = U(f"{PFX}{i}a", ip), U(f"{PFX}{i}b", ip.rsplit('.',1)[0] + ".251")
    for u in (a, b):
        r = u.call("POST", "/api/register", {"username": u.n, "password": PW, "display_name": u.n}, "register")
        if not r or r.status_code != 200: return
        u.csrf = r.json()["csrf"]
    r = a.call("POST", "/api/space", {"name": "Our", "started_on": "2023-08-07"}, "create space")
    if not r or r.status_code != 200: return
    code = r.json()["invite"]["code"]
    b.call("POST", "/api/space/join", {"code": code}, "join")
    for rd in range(ROUNDS):
        for u in (a, b):
            for p in ("/api/home", "/api/me", "/api/timeline", "/api/events", "/api/memories", "/api/missions", "/api/sky", "/api/reasons/today", "/api/cycle"):
                u.call("GET", p)
            u.call("POST", "/api/memories", files={"files": ("a.png", PNG, "image/png")}, data={"story": "s"})
            u.call("POST", "/api/events", {"title": "bday", "date": "2026-11-03", "recurring": 2, "remind": {"on": True, "days": [1, 7], "users": "both", "hour": 9}})
            u.call("POST", "/api/reasons", {"title": "because %d" % rd})
            u.call("POST", "/api/pulse", {})
            u.call("POST", "/api/feelings", data={"frames": "[]", "emoji": "💗", "note": "hi", "intensity": "3"})
            u.call("PUT", "/api/journal/2026-10-%02d" % (1+rd%27), {"body": "dear diary"*10, "mood": "happy"})
            u.call("PATCH", "/api/profile", {"notify_hour": rd % 24, "weekly_hour": (rd * 3) % 24})
            u.call("GET", "/api/know"); u.call("GET", "/api/letters"); u.call("GET", "/api/pigeons")
            u.call("POST", "/api/advisor", {"kind": "talk", "tone": "warm", "note": "hello"})
        time.sleep(random.random() * .3)
    a.call("POST", "/api/logout"); a.call("POST", "/api/login", {"username": a.n, "password": PW}, "login")
t0 = time.time()
sem = threading.Semaphore(int(sys.argv[3]) if len(sys.argv) > 3 else 120)
def w(i):
    with sem: run_pair(i)
ts = [threading.Thread(target=w, args=(i,)) for i in range(N)]
[t.start() for t in ts]; [t.join() for t in ts]
tot = time.time() - t0
print(f"pairs={N} users={2*N} wall={tot:.1f}s")
allv = sum(lat.values(), [])
print("requests", len(allv), "rps %.1f" % (len(allv)/tot))
print("exceptions", dict(errs))
print("--- non-2xx")
for (n, c), k in sorted(codes.items()):
    if c >= 300: print(c, n, k, "|", samples.get((n, c)))
print("--- slowest p95 (s)")
rows = sorted(((sorted(v)[int(len(v)*.95)-1 if len(v) > 1 else 0], sum(v)/len(v), len(v), k) for k, v in lat.items()), reverse=True)[:12]
for p95, avg, n, k in rows: print(f"p95={p95:.2f} avg={avg:.2f} n={n} {k}")
