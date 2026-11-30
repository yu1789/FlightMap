"""Sorazu 用のローカルサーバー（Python 標準ライブラリのみ）

- 静的ファイル（index.html など）を配信
- /api/prices  : Travelpayouts (Aviasales) Data API の最安値データを中継
- /api/status  : 動作モード（実データ / デモ）を返す

使い方:
    python server.py                 # http://localhost:8000
    set TRAVELPAYOUTS_TOKEN=xxxx     # もしくは .env に TRAVELPAYOUTS_TOKEN=xxxx を書く

トークンが無い場合は「デモ価格」（距離から作った架空の値）を返します。
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import random
import re
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from datetime import date, datetime, timedelta
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
API_URL = "https://api.travelpayouts.com/aviasales/v3/prices_for_dates"
CACHE_TTL = 15 * 60
CACHE_MAX = 2000                 # 常時稼働でメモリが増え続けないよう上限を設ける
RATE_LIMIT = int(os.environ.get("RATE_LIMIT", "60"))   # 1IPあたり /api/prices の回数（1分）
_cache: dict[str, tuple[float, dict]] = {}
_hits: dict[str, list[float]] = {}
_lock = threading.Lock()


def cache_get(key: str) -> dict | None:
    with _lock:
        hit = _cache.get(key)
        if hit and time.time() - hit[0] < CACHE_TTL:
            return hit[1]
    return None


def cache_put(key: str, payload: dict) -> None:
    with _lock:
        if len(_cache) >= CACHE_MAX:
            now = time.time()
            for k in [k for k, (t, _) in _cache.items() if now - t >= CACHE_TTL]:
                del _cache[k]
            while len(_cache) >= CACHE_MAX:
                del _cache[next(iter(_cache))]
        _cache[key] = (time.time(), payload)


def rate_limited(ip: str) -> bool:
    now = time.time()
    with _lock:
        recent = [t for t in _hits.get(ip, []) if now - t < 60]
        if len(recent) >= RATE_LIMIT:
            _hits[ip] = recent
            return True
        recent.append(now)
        _hits[ip] = recent
        if len(_hits) > 10000:
            _hits.clear()
    return False


def load_token() -> str:
    token = os.environ.get("TRAVELPAYOUTS_TOKEN", "").strip()
    env = ROOT / ".env"
    if not token and env.exists():
        for line in env.read_text(encoding="utf-8").splitlines():
            key, _, value = line.partition("=")
            if key.strip() == "TRAVELPAYOUTS_TOKEN":
                token = value.strip().strip('"').strip("'")
    return token


TOKEN = load_token()


# ---------- 空港データ（デモ価格の生成に使用） ----------
def load_airports() -> list[dict]:
    lines = []
    for name in ("airports.js", "airports-extra.js"):
        path = ROOT / "js" / name
        if path.exists():
            text = path.read_text(encoding="utf-8")
            lines += re.search(r"`(.*)`", text, re.S).group(1).strip().splitlines()
    out = []
    for line in lines:
        code, city, _en, _country, lat, lon, region, metro, *_ = line.strip().split("|") + [""]
        out.append({"code": code, "city": city, "lat": float(lat), "lon": float(lon),
                    "region": region, "metro": metro or code})
    return out


AIRPORTS = load_airports()


def dist_km(a: dict, b: dict) -> float:
    p1, p2 = math.radians(a["lat"]), math.radians(b["lat"])
    dp, dl = p2 - p1, math.radians(b["lon"] - a["lon"])
    h = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * 6371 * math.asin(math.sqrt(h))


def match_airports(code: str) -> list[dict]:
    code = code.upper()
    return [a for a in AIRPORTS if a["code"] == code or a["metro"] == code]


DEMO_CARRIERS = {
    "EA": ["NH", "JL", "MM", "ZG", "KE", "OZ", "7C", "CX", "CI", "BR", "MU", "UO"],
    "SEA": ["SQ", "TG", "VN", "PR", "MH", "GA", "TR", "AK", "VJ", "5J"],
    "SA": ["AI", "UL", "6E"],
    "ME": ["EK", "QR", "EY", "TK"],
    "EU": ["LH", "AF", "BA", "KL", "AY", "LX", "SK", "IB", "FR", "U2"],
    "AF": ["ET", "KQ", "MS", "AT"],
    "NA": ["UA", "AA", "DL", "AC", "AS", "B6"],
    "LA": ["LA", "AV", "CM", "AM"],
    "OC": ["QF", "NZ", "JQ", "FJ", "HA"],
}


SHORT_HAUL_LCC = {"MM", "7C", "UO", "FR", "U2", "AK", "VJ", "5J", "6E", "B6", "JQ"}


def pick_date(spec: str, rng: random.Random, earliest: date) -> date:
    if re.fullmatch(r"\d{4}-\d{2}-\d{2}", spec):
        return date.fromisoformat(spec)
    if re.fullmatch(r"\d{4}-\d{2}", spec):
        y, m = map(int, spec.split("-"))
        start = max(date(y, m, 1), earliest)
        end = (date(y + m // 12, m % 12 + 1, 1) - timedelta(days=1))
        if start > end:
            return end
        return start + timedelta(days=rng.randint(0, (end - start).days))
    return earliest + timedelta(days=rng.randint(7, 200))


def demo_prices(q: dict) -> dict:
    origins = match_airports(q.get("origin", ""))
    if not origins:
        return {"fares": [], "demo": True}
    dest_code = q.get("destination", "")
    dests = match_airports(dest_code) if dest_code else AIRPORTS
    one_way = q.get("one_way") == "true"
    direct = q.get("direct") == "true"
    today = date.today()
    fares = []
    for o in origins:
        for d in dests:
            if d["metro"] == o["metro"]:
                continue
            km = dist_km(o, d)
            if km < 150:
                continue
            seed = hashlib.md5(f"{o['code']}{d['code']}{q.get('departure_at')}{q.get('return_at')}".encode()).hexdigest()
            rng = random.Random(seed)
            pool = list(dict.fromkeys(DEMO_CARRIERS[o["region"]] + DEMO_CARRIERS[d["region"]]))
            if km > 5000:  # 長距離に近距離LCCが出ないように
                pool = [c for c in pool if c not in SHORT_HAUL_LCC] or pool
            for _ in range(rng.randint(2, 5)):
                transfers = 0 if km < 2500 else rng.choice([0, 1, 1, 2] if km > 9000 else [0, 0, 1])
                if direct and transfers:
                    continue
                if transfers == 0 and km > 14000:
                    continue
                base = (4000 + km * 7.5) * rng.uniform(0.7, 1.6) * (1.15 if transfers == 0 else 1.0)
                price = base * (1 if one_way else 1.75)
                dep = pick_date(q.get("departure_at", ""), rng, today + timedelta(days=1))
                hours = km / 800 + 0.6 + transfers * rng.uniform(1.5, 5)
                fare = {
                    "origin": o["metro"], "destination": d["metro"],
                    "origin_airport": o["code"], "destination_airport": d["code"],
                    "price": int(round(price, -2)), "airline": rng.choice(pool),
                    "flight_number": str(rng.randint(1, 999)),
                    "departure_at": f"{dep.isoformat()}T{rng.randint(6, 23):02d}:{rng.choice(['00', '15', '30', '45'])}:00",
                    "transfers": transfers, "duration": int(hours * 60), "link": "",
                }
                if not one_way:
                    ret_spec = q.get("return_at", "")
                    ret = pick_date(ret_spec, rng, dep + timedelta(days=2)) if ret_spec else dep + timedelta(days=rng.randint(2, 16))
                    if ret < dep:
                        ret = dep + timedelta(days=3)
                    fare["return_at"] = f"{ret.isoformat()}T{rng.randint(6, 23):02d}:00:00"
                    fare["return_transfers"] = transfers
                fares.append(fare)
    fares.sort(key=lambda f: f["price"])
    return {"fares": fares[:3000], "demo": True, "currency": "JPY"}


def live_prices(q: dict) -> dict:
    # 目的地なしの場合、通常の一覧だけだと近場の安い路線で上限が埋まるため、
    # 「目的地ごとの最安値 (unique)」も取得して合わせる
    if q.get("destination"):
        return fetch_live(q, unique=False)
    a = fetch_live(q, unique=True)
    b = fetch_live(q, unique=False)
    seen, fares = set(), []
    for f in a["fares"] + b["fares"]:
        k = (f.get("origin_airport"), f.get("destination_airport"), f.get("departure_at"),
             f.get("return_at"), f.get("airline"), f.get("price"))
        if k not in seen:
            seen.add(k)
            fares.append(f)
    return {"fares": fares, "demo": False, "currency": "JPY"}


def fetch_live(q: dict, unique: bool) -> dict:
    params = {
        "origin": q.get("origin", ""),
        "destination": q.get("destination", ""),
        "departure_at": q.get("departure_at", ""),
        "return_at": q.get("return_at", ""),
        "one_way": q.get("one_way", "true"),
        "direct": q.get("direct", "false"),
        "currency": "jpy",
        "sorting": "price",
        "unique": "true" if unique else "false",
        "limit": "1000",
        "page": "1",
    }
    params = {k: v for k, v in params.items() if v}
    url = API_URL + "?" + urllib.parse.urlencode(params)
    req = urllib.request.Request(url, headers={"X-Access-Token": TOKEN, "Accept-Encoding": "identity"})
    with urllib.request.urlopen(req, timeout=20) as res:
        data = json.loads(res.read().decode("utf-8"))
    if not data.get("success", True):
        raise RuntimeError(data.get("error") or "API error")
    fares = []
    for f in data.get("data", []):
        link = f.get("link") or ""
        f["link"] = ("https://www.aviasales.com" + link) if link.startswith("/") else link
        fares.append(f)
    return {"fares": fares, "demo": False, "currency": "JPY"}


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def log_message(self, fmt, *args):
        sys.stderr.write("[%s] %s\n" % (datetime.now().strftime("%H:%M:%S"), fmt % args))

    def send_json(self, status: int, payload: dict) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        parsed = urllib.parse.urlparse(self.path)
        if parsed.path == "/api/status":
            return self.send_json(200, {"demo": not TOKEN, "source": "demo" if not TOKEN else "travelpayouts"})
        if parsed.path == "/api/prices":
            q = {k: v[0] for k, v in urllib.parse.parse_qs(parsed.query).items()}
            if not re.fullmatch(r"[A-Za-z]{3}", q.get("origin", "")):
                return self.send_json(400, {"error": "origin は3文字のIATAコードで指定してください"})
            key = json.dumps(q, sort_keys=True)
            hit = cache_get(key)
            if hit:
                return self.send_json(200, hit)
            ip = self.client_address[0]
            if os.environ.get("BEHIND_CLOUDFLARE") == "1":  # Cloudflare Tunnel 経由のときだけ実IPヘッダを信用
                ip = self.headers.get("CF-Connecting-IP") or ip
            if rate_limited(ip):
                return self.send_json(429, {"error": "アクセスが集中しています。1分ほど待ってから再度お試しください"})
            try:
                payload = live_prices(q) if TOKEN else demo_prices(q)
            except urllib.error.HTTPError as e:
                return self.send_json(502, {"error": f"料金APIエラー: HTTP {e.code}"})
            except Exception as e:  # noqa: BLE001
                return self.send_json(502, {"error": f"料金APIエラー: {e}"})
            cache_put(key, payload)
            return self.send_json(200, payload)
        # 配信するのは index.html と css/ js/ 以下だけ（.env などを誤って公開しない）
        path = urllib.parse.unquote(parsed.path)
        if path in ("/", "/index.html", "/favicon.svg") or re.fullmatch(r"/(css|js)/[\w.-]+\.(css|js)", path):
            return super().do_GET()
        return self.send_error(404)


def main() -> None:
    # HOST=0.0.0.0 にすると同じLAN内の他の端末からもアクセスできます
    host = os.environ.get("HOST", "127.0.0.1")
    port = int(os.environ.get("PORT", "8000"))
    server = ThreadingHTTPServer((host, port), Handler)
    server.daemon_threads = True
    mode = "Travelpayouts 実データ" if TOKEN else "デモ価格（TRAVELPAYOUTS_TOKEN 未設定）"
    print(f"Sorazu: http://{'localhost' if host in ('127.0.0.1', '0.0.0.0') else host}:{port}  (bind {host})  [{mode}]", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
