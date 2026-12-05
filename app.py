import asyncio
import hmac
import http.cookiejar
import io
import json
import os
import re
import threading
import time
import urllib.parse
import urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Optional

import segno
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

BASE_URL = "https://dticket.railway.co.th/DTicketPublicWeb"
APP_USER_AGENT = "SRT-Seat-Finder/1.0 (PTtectStudio)"
APP_DIR = Path(__file__).parent
STATIC_DIR = APP_DIR / "static"

# SaaS Configuration via Environment Variables
SAAS_REQUIRE_KEY = os.getenv("SAAS_REQUIRE_KEY", "false").lower() == "true"
SAAS_API_KEYS = {
    k.strip() for k in os.getenv("SAAS_API_KEYS", "").split(",") if k.strip()
}
RATE_LIMIT_PER_MIN = int(os.getenv("SAAS_RATE_LIMIT_PER_MIN", "60"))
GLOBAL_RATE_LIMIT_PER_MIN = int(os.getenv("GLOBAL_RATE_LIMIT_PER_MIN", "120"))
SRT_CACHE_TTL_SEC = int(os.getenv("SRT_CACHE_TTL_SEC", "300"))
TTS_CACHE_TTL_SEC = int(os.getenv("TTS_CACHE_TTL_SEC", "60"))
UPSTASH_URL = os.getenv("UPSTASH_REDIS_REST_URL", "").strip().rstrip("/")
UPSTASH_TOKEN = os.getenv("UPSTASH_REDIS_REST_TOKEN", "").strip()
ADMIN_SECRET = os.getenv("ADMIN_SECRET", "ptadmin2026").strip()
ADMIN_PATH = "/" + os.getenv("ADMIN_PATH", "_pt_ops_8f4k2").strip().lstrip("/")
DONATE_PROMPTPAY_ID = os.getenv("DONATE_PROMPTPAY_ID", "").strip()
DONATE_MERCHANT_QR = os.getenv(
    "DONATE_MERCHANT_QR",
    "0002010102110216433273000146620304155290090001466201531267607642676076400000221294700630820016A000000677010112011501075360003740602150060010313006470320261203O500000000000051280014A000000004101001064169665204541153037645802TH5912PTtectStudio6012Pathum Thani623605209RZKIFmx6gcku6300647070844778681630489BA",
).strip()
DONATE_NAME = os.getenv("DONATE_NAME", "PTtectStudio").strip()
DONATE_BMC_URL = os.getenv("DONATE_BMC_URL", "").strip()
SITE_CREDIT = os.getenv("SITE_CREDIT", "© 2026 PTtectStudio • สงวนลิขสิทธิ์").strip()

app = FastAPI(
    title="SRT Seat Finder API",
    description=(
        "**Non-Commercial Public API** สำหรับการศึกษาและใช้งานส่วนตัวเท่านั้น "
        "ห้ามนำไปใช้ในเชิงพาณิชย์โดยไม่ได้รับอนุญาตจากผู้พัฒนา (PTtectStudio)\n\n"
        "**PDPA Notice:** ระบบมีการจัดเก็บ IP Address และ `X-API-Key` ชั่วคราวในหน่วยความจำ (Memory) "
        "และ Log เพื่อควบคุม Rate Limit และความปลอดภัยของระบบเท่านั้น\n\n"
        "*โปรเจกต์อิสระ ไม่ใช่ระบบอย่างเป็นทางการของการรถไฟแห่งประเทศไทย (รฟท.)*"
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
    expose_headers=["X-RateLimit-Limit", "X-RateLimit-Remaining"],
)


@app.middleware("http")
async def security_headers_middleware(request: Request, call_next):
    resp = await call_next(request)
    resp.headers["X-Powered-By"] = "SRT Seat Finder by PTtectStudio"
    resp.headers["X-Content-Type-Options"] = "nosniff"
    resp.headers["X-Frame-Options"] = "DENY"
    resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    resp.headers["Permissions-Policy"] = "geolocation=(), microphone=(), camera=()"
    resp.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
    if not request.url.path.startswith(("/docs", "/redoc")):
        resp.headers["Content-Security-Policy"] = (
            "default-src 'self'; "
            "script-src 'self' 'unsafe-inline' https://unpkg.com; "
            "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://unpkg.com; "
            "font-src 'self' https://fonts.gstatic.com; "
            "img-src 'self' data: https://tile.openstreetmap.org https://*.tile.openstreetmap.org https://unpkg.com; "
            "connect-src 'self'; "
            "form-action 'self' https://dticket.railway.co.th; "
            "frame-ancestors 'none'"
        )
    if request.url.path.startswith(ADMIN_PATH):
        resp.headers["Cache-Control"] = "no-store, no-cache, must-revalidate"
        resp.headers["X-Robots-Tag"] = "noindex, nofollow"
    return resp

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")

_stations_cache: Dict[str, Any] = {"data": None, "ts": 0.0}
_ttl_cache: Dict[str, Dict[str, Any]] = {}
_cache_lock = threading.Lock()
_rate_buckets: Dict[str, List[float]] = defaultdict(list)
_global_rate_bucket: List[float] = []
_rate_lock = threading.Lock()
_executor = ThreadPoolExecutor(max_workers=4)
_coach_executor = ThreadPoolExecutor(max_workers=8)
_session_lock = threading.Lock()
_shared_cj = http.cookiejar.CookieJar()
_shared_opener = urllib.request.build_opener(
    urllib.request.HTTPCookieProcessor(_shared_cj)
)
_shared_opener.addheaders = [
    ("User-Agent", APP_USER_AGENT),
    ("Accept-Language", "th-TH,th;q=0.9,en;q=0.8"),
]
_shared_session_ts: float = 0.0


def _cache_get(key: str, ttl: int) -> Optional[Any]:
    now = time.time()
    with _cache_lock:
        entry = _ttl_cache.get(key)
        if entry and (now - entry["ts"]) < ttl:
            return entry["data"]
        if entry:
            _ttl_cache.pop(key, None)

    if UPSTASH_URL and UPSTASH_TOKEN:
        try:
            req = urllib.request.Request(
                f"{UPSTASH_URL}/get/{urllib.parse.quote(key, safe='')}",
                headers={"Authorization": f"Bearer {UPSTASH_TOKEN}"},
            )
            with urllib.request.urlopen(req, timeout=2) as resp:
                body = json.loads(resp.read().decode("utf-8"))
                raw_val = body.get("result")
                if raw_val:
                    parsed = json.loads(raw_val)
                    with _cache_lock:
                        _ttl_cache[key] = {"data": parsed, "ts": now}
                    return parsed
        except Exception:
            pass
    return None


def _cache_set(key: str, data: Any, ttl: int = SRT_CACHE_TTL_SEC) -> None:
    now = time.time()
    with _cache_lock:
        if len(_ttl_cache) > 500:
            oldest = sorted(_ttl_cache.items(), key=lambda kv: kv[1]["ts"])[:100]
            for k, _ in oldest:
                _ttl_cache.pop(k, None)
        _ttl_cache[key] = {"data": data, "ts": now}

    if UPSTASH_URL and UPSTASH_TOKEN:
        try:
            payload = json.dumps(["SETEX", key, ttl, json.dumps(data, ensure_ascii=False)]).encode("utf-8")
            req = urllib.request.Request(
                UPSTASH_URL,
                data=payload,
                headers={
                    "Authorization": f"Bearer {UPSTASH_TOKEN}",
                    "Content-Type": "application/json",
                },
            )
            urllib.request.urlopen(req, timeout=2).read()
        except Exception:
            pass


_stats_lock = threading.Lock()
_mem_counters: Dict[str, int] = defaultdict(int)
_mem_routes: Dict[str, int] = defaultdict(int)
_mem_tips: List[Dict[str, Any]] = []
_mem_search_logs: List[Dict[str, Any]] = []


def _bkk_today() -> str:
    return (datetime.utcnow() + timedelta(hours=7)).strftime("%Y-%m-%d")


def _station_label(station_id: str) -> str:
    data = _stations_cache.get("data") or []
    for st in data:
        if str(st.get("id", "")) == str(station_id):
            return st.get("nameTh") or str(station_id)
    return str(station_id)


def _upstash_cmd(cmd: List[Any]) -> Optional[Any]:
    if not (UPSTASH_URL and UPSTASH_TOKEN):
        return None
    try:
        req = urllib.request.Request(
            UPSTASH_URL,
            data=json.dumps(cmd, ensure_ascii=False).encode("utf-8"),
            headers={
                "Authorization": f"Bearer {UPSTASH_TOKEN}",
                "Content-Type": "application/json",
            },
        )
        with urllib.request.urlopen(req, timeout=2) as resp:
            return json.loads(resp.read().decode("utf-8")).get("result")
    except Exception:
        return None


def _stats_incr(metric: str, amount: int = 1) -> None:
    today = _bkk_today()
    with _stats_lock:
        _mem_counters[metric] += amount
        _mem_counters[f"daily:{today}:{metric}"] += amount
    if UPSTASH_URL and UPSTASH_TOKEN:
        _upstash_cmd(["INCRBY", f"srt:stat:{metric}", amount])
        _upstash_cmd(["INCRBY", f"srt:stat:daily:{today}:{metric}", amount])


def _stats_track_route(origin_id: str, dest_id: str) -> None:
    rk = f"{origin_id}->{dest_id}"
    with _stats_lock:
        _mem_routes[rk] += 1
    if UPSTASH_URL and UPSTASH_TOKEN:
        _upstash_cmd(["ZINCRBY", "srt:routes", 1, rk])


def _stats_log_search(
    source: str,
    origin_id: str,
    dest_id: str,
    start_date: str,
    end_date: str,
    coach_class: str = "all",
    seat_type: str = "all",
    air_type: str = "all",
    min_seats: int = 1,
    train_filter: str = "",
) -> None:
    entry = {
        "searchedAt": (datetime.utcnow() + timedelta(hours=7)).strftime("%Y-%m-%d %H:%M:%S"),
        "source": source,
        "originId": str(origin_id),
        "destId": str(dest_id),
        "originName": _station_label(origin_id),
        "destName": _station_label(dest_id),
        "startDate": start_date,
        "endDate": end_date,
        "coachClass": coach_class,
        "seatType": seat_type,
        "airType": air_type,
        "minSeats": int(min_seats),
        "trainFilter": (train_filter or "").strip()[:50],
    }
    with _stats_lock:
        _mem_search_logs.insert(0, entry)
        if len(_mem_search_logs) > 500:
            _mem_search_logs.pop()
    if UPSTASH_URL and UPSTASH_TOKEN:
        _upstash_cmd(["LPUSH", "srt:search_logs", json.dumps(entry, ensure_ascii=False)])
        _upstash_cmd(["LTRIM", "srt:search_logs", 0, 499])


def _tip_add(amount: float, note: str = "") -> Dict[str, Any]:
    entry = {
        "amount": round(float(amount), 2),
        "note": note.strip()[:120],
        "recordedAt": (datetime.utcnow() + timedelta(hours=7)).strftime("%Y-%m-%d %H:%M:%S"),
    }
    with _stats_lock:
        _mem_tips.insert(0, entry)
        if len(_mem_tips) > 200:
            _mem_tips.pop()
    if UPSTASH_URL and UPSTASH_TOKEN:
        _upstash_cmd(["LPUSH", "srt:tips", json.dumps(entry, ensure_ascii=False)])
        _upstash_cmd(["INCRBYFLOAT", "srt:tips_total", entry["amount"]])
    return entry


def _stats_snapshot() -> Dict[str, Any]:
    today = _bkk_today()
    metrics = [
        "page_views",
        "availability_searches",
        "timetable_views",
        "tracking_views",
        "tip_qr_views",
        "tip_qr_intent_thb",
    ]
    redis_active = bool(UPSTASH_URL and UPSTASH_TOKEN)
    totals: Dict[str, int] = {}
    daily: Dict[str, int] = {}
    top_routes: List[Dict[str, Any]] = []
    tips: List[Dict[str, Any]] = []
    tips_total = 0.0
    recent_searches: List[Dict[str, Any]] = []

    if redis_active:
        keys = [f"srt:stat:{m}" for m in metrics] + [f"srt:stat:daily:{today}:{m}" for m in metrics]
        vals = _upstash_cmd(["MGET", *keys]) or []
        for idx, m in enumerate(metrics):
            totals[m] = int(vals[idx] or 0) if idx < len(vals) else 0
            d_idx = idx + len(metrics)
            daily[m] = int(vals[d_idx] or 0) if d_idx < len(vals) else 0
        raw_routes = _upstash_cmd(["ZREVRANGE", "srt:routes", 0, 9, "WITHSCORES"]) or []
        for i in range(0, len(raw_routes), 2):
            top_routes.append({"route": raw_routes[i], "count": int(float(raw_routes[i + 1]))})
        raw_tips = _upstash_cmd(["LRANGE", "srt:tips", 0, 49]) or []
        tips = [json.loads(x) for x in raw_tips]
        raw_total = _upstash_cmd(["GET", "srt:tips_total"])
        tips_total = float(raw_total or 0.0)
        raw_searches = _upstash_cmd(["LRANGE", "srt:search_logs", 0, 99]) or []
        recent_searches = [json.loads(x) for x in raw_searches]
    else:
        with _stats_lock:
            for m in metrics:
                totals[m] = _mem_counters[m]
                daily[m] = _mem_counters[f"daily:{today}:{m}"]
            top_routes = [
                {"route": k, "count": v}
                for k, v in sorted(_mem_routes.items(), key=lambda kv: -kv[1])[:10]
            ]
            tips = list(_mem_tips[:50])
            tips_total = round(sum(t["amount"] for t in _mem_tips), 2)
            recent_searches = list(_mem_search_logs[:100])

    return {
        "persistent": redis_active,
        "today": today,
        "totals": totals,
        "daily": daily,
        "topRoutes": top_routes,
        "tipsTotalThb": round(tips_total, 2),
        "tips": tips,
        "recentSearches": recent_searches,
    }


def _get_client_ip(request: Request) -> str:
    xff = request.headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "anonymous"


def verify_saas_access(
    request: Request,
    response: Response,
    x_api_key: Optional[str] = Header(default=None, alias="X-API-Key"),
    api_key: Optional[str] = Query(default=None),
) -> str:
    """Optional API Key authentication + per-client and global rate limiting for /api/v1/*."""
    key = x_api_key or api_key or ""
    if SAAS_REQUIRE_KEY:
        valid = bool(key) and (
            not SAAS_API_KEYS
            or any(hmac.compare_digest(key, k) for k in SAAS_API_KEYS)
        )
        if not valid:
            raise HTTPException(
                status_code=401,
                detail={
                    "error": "invalid_api_key",
                    "message": "Missing or invalid X-API-Key header.",
                },
            )

    client_id = key or _get_client_ip(request)
    now = time.time()
    window_start = now - 60.0

    with _rate_lock:
        # Global rate limit to protect upstream SRT servers
        global _global_rate_bucket
        _global_rate_bucket = [t for t in _global_rate_bucket if t > window_start]
        if len(_global_rate_bucket) >= GLOBAL_RATE_LIMIT_PER_MIN:
            raise HTTPException(
                status_code=429,
                detail={
                    "error": "global_rate_limit_exceeded",
                    "message": "System busy protecting upstream SRT servers. Please retry shortly.",
                },
            )

        hits = [t for t in _rate_buckets[client_id] if t > window_start]
        if len(hits) >= RATE_LIMIT_PER_MIN:
            raise HTTPException(
                status_code=429,
                detail={
                    "error": "rate_limit_exceeded",
                    "message": f"Rate limit exceeded ({RATE_LIMIT_PER_MIN} requests/minute).",
                },
            )
        hits.append(now)
        _rate_buckets[client_id] = hits
        _global_rate_bucket.append(now)

    response.headers["X-RateLimit-Limit"] = str(RATE_LIMIT_PER_MIN)
    response.headers["X-RateLimit-Remaining"] = str(
        max(0, RATE_LIMIT_PER_MIN - len(hits))
    )
    return client_id


class SRTClient:
    """Thread-safe lightweight HTTP client for SRT D-Ticket public endpoints."""

    def ensure_session(self) -> None:
        global _shared_session_ts
        now = time.time()
        if (now - _shared_session_ts) < 1200 and len(_shared_cj) > 0:
            return
        with _session_lock:
            now = time.time()
            if (now - _shared_session_ts) < 1200 and len(_shared_cj) > 0:
                return
            req = urllib.request.Request(f"{BASE_URL}/home/Home")
            with _shared_opener.open(req, timeout=15) as resp:
                resp.read()
            _shared_session_ts = time.time()

    def post_form(self, path: str, params: Dict[str, str]) -> Dict[str, Any]:
        self.ensure_session()
        data = urllib.parse.urlencode(params).encode("utf-8")
        req = urllib.request.Request(
            f"{BASE_URL}/{path}",
            data=data,
            headers={
                "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
                "X-Requested-With": "XMLHttpRequest",
                "Referer": f"{BASE_URL}/booking/booking",
            },
        )
        with _shared_opener.open(req, timeout=15) as resp:
            raw = resp.read().decode("utf-8")
        return json.loads(raw)


def fetch_stations_sync() -> List[Dict[str, Any]]:
    now = time.time()
    if _stations_cache["data"] is not None and (now - _stations_cache["ts"]) < 3600:
        return _stations_cache["data"]

    client = SRTClient()
    res = client.post_form("home/Home/getStation", {"LineId": ""})
    stations = res.get("data") or []
    cleaned = [
        {
            "id": str(s.get("stationId", "")),
            "no": str(s.get("stationNo", "")),
            "nameTh": s.get("stationNameTh", ""),
            "nameEn": s.get("stationNameEn", ""),
            "codeTh": s.get("stationCodeTh", ""),
            "codeEn": s.get("stationCodeEn", ""),
            "lineId": str(s.get("lineId", "")),
        }
        for s in stations
        if s.get("status", "Y") == "Y"
    ]
    _stations_cache["data"] = cleaned
    _stations_cache["ts"] = now
    return cleaned


def scan_single_date_sync(
    date_str: str,
    origin_id: str,
    dest_id: str,
    coach_class: str = "all",
    seat_type: str = "all",
    air_type: str = "all",
    min_seats: int = 1,
    train_filter: str = "",
) -> Dict[str, Any]:
    """Fetch all trips and coaches for a single date (dd/mm/yyyy AD) and filter matches."""
    client = SRTClient()
    trip_cache_key = f"trip:{origin_id}:{dest_id}:{date_str}"
    trip_res = _cache_get(trip_cache_key, SRT_CACHE_TTL_SEC)
    if trip_res is None:
        try:
            trip_res = client.post_form(
                "booking/booking/getTrip",
                {
                    "tripType": "1",
                    "provinceStartId": origin_id,
                    "provinceEndId": dest_id,
                    "dateStart": date_str,
                    "dateEnd": "",
                },
            )
            if trip_res.get("errorCode") == "S_SUCCESS":
                _cache_set(trip_cache_key, trip_res)
        except Exception as exc:
            return {
                "date": date_str,
                "error": str(exc),
                "trains": [],
                "matchedCount": 0,
                "totalTrains": 0,
            }

    if trip_res.get("errorCode") != "S_SUCCESS" or not trip_res.get("data"):
        return {
            "date": date_str,
            "error": None,
            "trains": [],
            "matchedCount": 0,
            "totalTrains": 0,
        }

    trips = trip_res["data"]
    train_filter_tokens = [
        t.strip().lower() for t in train_filter.split(",") if t.strip()
    ]

    filtered_trips = []
    for t in trips:
        train_no = str(t.get("trainNo", ""))
        train_type_th = t.get("trainTypeNameTh", "")
        if train_filter_tokens:
            haystack = (
                f"{train_no} {train_type_th} {t.get('trainTypeNameEn', '')}".lower()
            )
            if not any(tok in haystack for tok in train_filter_tokens):
                continue
        filtered_trips.append(t)

    def _fetch_coaches_for_trip(t: Dict[str, Any]) -> List[Dict[str, Any]]:
        trip_id_str = str(t["tripId"])
        coach_cache_key = f"coach:{trip_id_str}:{origin_id}:{dest_id}"
        coaches = _cache_get(coach_cache_key, SRT_CACHE_TTL_SEC)
        if coaches is not None:
            return coaches
        try:
            coach_res = client.post_form(
                "booking/booking/getTrainCoach",
                {
                    "tripId": trip_id_str,
                    "provinceStartId": origin_id,
                    "provinceEndId": dest_id,
                },
            )
            coaches = (coach_res.get("data") or {}).get("results") or []
            if coach_res.get("errorCode") == "S_SUCCESS":
                _cache_set(coach_cache_key, coaches)
            return coaches
        except Exception:
            return []

    coaches_list = list(_coach_executor.map(_fetch_coaches_for_trip, filtered_trips))

    trains_out = []
    matched_trains = 0

    for t, coaches in zip(filtered_trips, coaches_list):
        train_no = str(t.get("trainNo", ""))
        train_type_th = t.get("trainTypeNameTh", "")

        matched_coaches = []
        for c in coaches:
            c_class = str(c.get("coachClass", ""))
            c_seat = str(c.get("coachSeatType", ""))
            c_air = str(c.get("coachAirType", ""))
            avail = int(c.get("availableSeatCount") or 0)

            if coach_class and coach_class != "all" and c_class != coach_class:
                continue
            if seat_type and seat_type != "all" and c_seat != seat_type:
                continue
            if air_type and air_type != "all" and c_air != air_type:
                continue
            if avail < min_seats:
                continue

            prices = [
                float(s["seatFeeAmt"])
                for s in (c.get("coachSeats") or [])
                if s.get("seatFeeAmt") is not None
            ]
            seat_labels = [
                {
                    "name": s.get("seatTypNameTh") or c.get("coachSeatTypeTh", ""),
                    "price": s.get("seatFeeAmt"),
                }
                for s in (c.get("coachSeats") or [])
            ]

            matched_coaches.append(
                {
                    "coachId": c.get("coachId"),
                    "coachNo": c.get("coachNo"),
                    "coachDesc": c.get("coachDesc", ""),
                    "coachClass": c_class,
                    "coachClassDescTh": c.get("coachClassDescTh", ""),
                    "coachSeatType": c_seat,
                    "coachSeatTypeTh": c.get("coachSeatTypeTh", ""),
                    "coachAirType": c_air,
                    "coachAirTypeTh": c.get("coachAirTypeTh", ""),
                    "availableSeatCount": avail,
                    "minPrice": min(prices) if prices else None,
                    "maxPrice": max(prices) if prices else None,
                    "seats": seat_labels,
                }
            )

        if matched_coaches:
            matched_trains += 1
            trains_out.append(
                {
                    "tripId": t.get("tripId"),
                    "trainNo": train_no,
                    "trainTypeNameTh": train_type_th,
                    "trainTypeNameEn": t.get("trainTypeNameEn", ""),
                    "departureTime": t.get("departureTime", ""),
                    "arrivalTime": t.get("arrivalTime", ""),
                    "coaches": matched_coaches,
                    "totalAvailableSeats": sum(
                        c["availableSeatCount"] for c in matched_coaches
                    ),
                }
            )

    return {
        "date": date_str,
        "error": None,
        "trains": trains_out,
        "matchedCount": matched_trains,
        "totalTrains": len(trips),
    }


class TipRecordBody(BaseModel):
    amount: float
    note: str = ""


_admin_failures: Dict[str, List[float]] = defaultdict(list)
_admin_lock = threading.Lock()


def verify_admin(
    request: Request,
    x_admin_key: Optional[str] = Header(default=None, alias="X-Admin-Key"),
) -> None:
    ip = _get_client_ip(request)
    now = time.time()
    with _admin_lock:
        fails = [t for t in _admin_failures[ip] if t > now - 900]
        _admin_failures[ip] = fails
        if len(fails) >= 5:
            raise HTTPException(
                status_code=429,
                detail="Too many failed login attempts. Locked for 15 minutes.",
            )

    if not x_admin_key or not hmac.compare_digest(x_admin_key, ADMIN_SECRET):
        with _admin_lock:
            _admin_failures[ip].append(now)
        raise HTTPException(status_code=401, detail="Unauthorized")

    with _admin_lock:
        _admin_failures.pop(ip, None)


@app.get("/", include_in_schema=False)
async def index() -> FileResponse:
    _stats_incr("page_views")
    return FileResponse(str(STATIC_DIR / "index.html"))


@app.get(ADMIN_PATH, include_in_schema=False)
async def admin_page() -> FileResponse:
    return FileResponse(str(APP_DIR / "private_admin.html"))


@app.get(f"{ADMIN_PATH}/stats", include_in_schema=False)
async def api_admin_stats(_: None = Depends(verify_admin)) -> Dict[str, Any]:
    return _stats_snapshot()


@app.post(f"{ADMIN_PATH}/tips", include_in_schema=False)
async def api_admin_add_tip(
    body: TipRecordBody,
    _: None = Depends(verify_admin),
) -> Dict[str, Any]:
    if body.amount <= 0 or body.amount > 1000000:
        raise HTTPException(status_code=400, detail="Invalid amount")
    entry = _tip_add(body.amount, body.note)
    return {"ok": True, "entry": entry}


# ---------------- SaaS REST API v1 ----------------


@app.get("/api/v1/health", tags=["System"])
async def health_check() -> Dict[str, Any]:
    return {
        "status": "ok",
        "service": "srt-seat-finder-api",
        "version": "1.0.0",
        "apiKeyRequired": SAAS_REQUIRE_KEY,
        "rateLimitPerMin": RATE_LIMIT_PER_MIN,
    }


def _tlv(tag: str, value: str) -> str:
    return f"{tag}{len(value):02d}{value}"


def _crc16_ccitt(data: str) -> str:
    crc = 0xFFFF
    for ch in data.encode("ascii"):
        crc ^= ch << 8
        for _ in range(8):
            if crc & 0x8000:
                crc = ((crc << 1) ^ 0x1021) & 0xFFFF
            else:
                crc = (crc << 1) & 0xFFFF
    return f"{crc:04X}"


def generate_promptpay_payload(target: str, amount: Optional[float] = None) -> str:
    digits = "".join(c for c in target if c.isdigit())
    if len(digits) == 10 and digits.startswith("0"):
        target_field = _tlv("01", "0066" + digits[1:])
    elif len(digits) == 13:
        target_field = _tlv("02", digits)
    elif len(digits) == 15:
        target_field = _tlv("03", digits)
    else:
        target_field = _tlv("01", digits)

    merchant_info = _tlv("00", "A000000677010111") + target_field
    parts = [
        _tlv("00", "01"),
        _tlv("01", "12" if amount and amount > 0 else "11"),
        _tlv("29", merchant_info),
        _tlv("53", "764"),
        _tlv("58", "TH"),
    ]
    if amount and amount > 0:
        parts.append(_tlv("54", f"{amount:.2f}"))

    body = "".join(parts) + "6304"
    return body + _crc16_ccitt(body)


def generate_merchant_qr_payload(base_payload: str, amount: Optional[float] = None) -> str:
    if not amount or amount <= 0:
        return base_payload
    i = 0
    tags = []
    while i < len(base_payload) - 8:
        t = base_payload[i : i + 2]
        l = int(base_payload[i + 2 : i + 4])
        v = base_payload[i + 4 : i + 4 + l]
        tags.append((t, v))
        i += 4 + l
    out = []
    for t, v in tags:
        if t == "01":
            out.append(_tlv("01", "12"))
        elif t == "53":
            out.append(_tlv("53", v))
            out.append(_tlv("54", f"{amount:.2f}"))
        elif t == "54":
            continue
        else:
            out.append(_tlv(t, v))
    body = "".join(out) + "6304"
    return body + _crc16_ccitt(body)


@app.get("/api/v1/donate-qr", tags=["System"])
async def api_v1_donate_qr(
    amount: Optional[float] = Query(default=None, ge=0, le=100000),
) -> Dict[str, Any]:
    if DONATE_MERCHANT_QR and not DONATE_PROMPTPAY_ID:
        configured = True
        payload = generate_merchant_qr_payload(DONATE_MERCHANT_QR, amount)
    elif DONATE_PROMPTPAY_ID:
        configured = True
        payload = generate_promptpay_payload(DONATE_PROMPTPAY_ID, amount)
    else:
        configured = False
        payload = ""

    return {
        "configured": configured,
        "name": DONATE_NAME,
        "amount": amount,
        "payload": payload,
        "bmcUrl": DONATE_BMC_URL,
    }


@app.get("/api/v1/donate-qr.png", tags=["System"])
async def api_v1_donate_qr_png(
    amount: Optional[float] = Query(default=None, ge=0, le=100000),
) -> Response:
    if DONATE_MERCHANT_QR and not DONATE_PROMPTPAY_ID:
        payload = generate_merchant_qr_payload(DONATE_MERCHANT_QR, amount)
    elif DONATE_PROMPTPAY_ID:
        payload = generate_promptpay_payload(DONATE_PROMPTPAY_ID, amount)
    else:
        raise HTTPException(status_code=404, detail="Donate QR not configured")

    _stats_incr("tip_qr_views")
    if amount and amount > 0:
        _stats_incr("tip_qr_intent_thb", int(round(amount)))

    qr = segno.make(payload, error="M")
    buf = io.BytesIO()
    qr.save(buf, kind="png", scale=8, border=2)
    return Response(
        content=buf.getvalue(),
        media_type="image/png",
        headers={"Cache-Control": "public, max-age=300"},
    )


STATION_COORDS: Dict[str, List[float]] = {
    "กรุงเทพอภิวัฒน์": [13.8037, 100.5403],
    "กรุงเทพ": [13.7393, 100.5170],
    "บางซื่อ": [13.8027, 100.5396],
    "ดอนเมือง": [13.9144, 100.5983],
    "รังสิต": [13.9875, 100.6016],
    "อยุธยา": [14.3574, 100.5836],
    "ลพบุรี": [14.7988, 100.6137],
    "นครสวรรค์": [15.6897, 100.1355],
    "พิษณุโลก": [16.8172, 100.2643],
    "อุตรดิตถ์": [17.6203, 100.0987],
    "ศิลาอาสน์": [17.6431, 100.1072],
    "เด่นชัย": [17.9818, 100.0566],
    "ลำปาง": [18.2818, 99.4716],
    "ลำพูน": [18.5774, 99.0191],
    "เชียงใหม่": [18.7834, 99.0173],
    "สระบุรี": [14.5289, 100.9102],
    "แก่งคอย": [14.5877, 100.9949],
    "ปากช่อง": [14.7082, 101.4106],
    "นครราชสีมา": [14.9712, 102.0785],
    "ชุมทางถนนจิระ": [14.9729, 102.1112],
    "บัวใหญ่": [15.5861, 102.4264],
    "ขอนแก่น": [16.4316, 102.8287],
    "อุดรธานี": [17.4063, 102.8012],
    "หนองคาย": [17.8686, 102.7289],
    "บุรีรัมย์": [14.9977, 103.1038],
    "สุรินทร์": [14.8837, 103.4939],
    "ศรีสะเกษ": [15.1149, 104.3292],
    "อุบลราชธานี": [15.1972, 104.8594],
    "หัวหมาก": [13.7383, 100.6454],
    "ลาดกระบัง": [13.7282, 100.7478],
    "ฉะเชิงเทรา": [13.6887, 101.0632],
    "ปราจีนบุรี": [14.0574, 101.3688],
    "อรัญประเทศ": [13.6929, 102.4998],
    "ชลบุรี": [13.3611, 101.0067],
    "พัทยา": [12.9422, 100.9096],
    "บ้านพลูตาหลวง": [12.7126, 100.9602],
    "ศาลายา": [13.8027, 100.3237],
    "นครปฐม": [13.8229, 100.0623],
    "ราชบุรี": [13.5364, 99.8213],
    "เพชรบุรี": [13.1126, 99.9403],
    "ชะอำ": [12.7995, 99.9669],
    "ห้วยทรายใต้": [12.6626, 99.9547],
    "หัวหิน": [12.5673, 99.9547],
    "ปราณบุรี": [12.3853, 99.9143],
    "กุยบุรี": [12.0837, 99.8532],
    "ประจวบคีรีขันธ์": [11.8105, 99.7945],
    "ชุมพร": [10.4966, 99.1802],
    "สุราษฎร์ธานี": [9.1235, 99.2336],
    "ทุ่งสง": [8.1636, 99.6798],
    "นครศรีธรรมราช": [8.4296, 99.9562],
    "พัทลุง": [7.6164, 100.0728],
    "หาดใหญ่": [7.0049, 100.4682],
    "ยะลา": [6.5416, 101.2804],
    "สุไหงโก-ลก": [6.0294, 101.9652],
    "ปาดังเบซาร์": [6.6639, 100.3228],
    "กาญจนบุรี": [14.0342, 99.5326],
}

LINE_FALLBACK_COORDS: Dict[str, List[float]] = {
    "สายเหนือ": [16.8172, 100.2643],
    "สายตะวันออกเฉียงเหนือ": [15.5861, 102.4264],
    "สายอีสาน": [15.5861, 102.4264],
    "สายตะวันออก": [13.6887, 101.0632],
    "สายใต้": [10.4966, 99.1802],
    "กรุงเทพ": [13.8037, 100.5403],
}


def _find_coords(station_name: Optional[str], line_name: Optional[str]) -> List[float]:
    if station_name:
        for k, coords in STATION_COORDS.items():
            if k in station_name or station_name in k:
                return coords
    if line_name:
        for k, coords in LINE_FALLBACK_COORDS.items():
            if k in line_name:
                return coords
    return [13.8037, 100.5403]


def fetch_tts_network_sync() -> Dict[str, Any]:
    cached = _cache_get("tts:network", TTS_CACHE_TTL_SEC)
    if cached is not None:
        return cached

    headers = {
        "User-Agent": APP_USER_AGENT,
        "Accept": "application/json",
    }
    net_req = urllib.request.Request(
        "https://ttsview.railway.co.th/ttsAPI/public/network-status", headers=headers
    )
    sum_req = urllib.request.Request(
        "https://ttsview.railway.co.th/ttsAPI/public/service-summary", headers=headers
    )
    with urllib.request.urlopen(net_req, timeout=10) as r1:
        network = json.loads(r1.read().decode("utf-8"))
    with urllib.request.urlopen(sum_req, timeout=10) as r2:
        summary = json.loads(r2.read().decode("utf-8"))

    alerts: List[Dict[str, Any]] = []
    for inc in summary.get("incidents") or []:
        st = inc.get("station_name") or inc.get("section_from_name") or ""
        ln = inc.get("line_name") or ""
        alerts.append(
            {
                "kind": "incident",
                "title": inc.get("type_name") or "เหตุขัดข้อง",
                "station": st or ln or "ไม่ระบุจุด",
                "line": ln,
                "reason": inc.get("reason") or inc.get("description") or "",
                "start": inc.get("start_datetime") or "",
                "coords": _find_coords(st, ln),
            }
        )

    for res in (summary.get("restrictions") or {}).get("active") or []:
        st = res.get("station_name") or ""
        sec_from = res.get("section_from_name") or ""
        sec_to = res.get("section_to_name") or ""
        loc_label = st or (f"{sec_from} – {sec_to}" if sec_from else "ไม่ระบุช่วง")
        ln = res.get("line_name") or ""
        alerts.append(
            {
                "kind": res.get("restriction_code") or "restriction",
                "title": res.get("type_name") or "ข้อจำกัดการเดินรถ",
                "station": loc_label,
                "line": ln,
                "reason": res.get("reason") or "",
                "start": res.get("start_datetime") or "",
                "blocksTrain": bool(res.get("blocks_train")),
                "coords": _find_coords(st or sec_from, ln),
            }
        )

    result = {
        "generatedAt": network.get("generated_at") or summary.get("generated_at"),
        "zones": network.get("zones") or [],
        "alerts": alerts,
    }
    _cache_set("tts:network", result)
    return result


@app.get("/api/v1/tracking/network", tags=["Tracking"])
async def api_v1_tracking_network(
    _: str = Depends(verify_saas_access),
) -> Dict[str, Any]:
    _stats_incr("tracking_views")
    loop = asyncio.get_running_loop()
    try:
        return await loop.run_in_executor(_executor, fetch_tts_network_sync)
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Unable to fetch SRT TTS network status: {exc}",
        )


def fetch_trips_fast_sync(origin_id: str, dest_id: str, date_dmy: str) -> List[Dict[str, Any]]:
    trip_cache_key = f"trip:{origin_id}:{dest_id}:{date_dmy}"
    res = _cache_get(trip_cache_key, SRT_CACHE_TTL_SEC)
    if res is None:
        client = SRTClient()
        res = client.post_form(
            "booking/booking/getTrip",
            {
                "tripType": "1",
                "provinceStartId": origin_id,
                "provinceEndId": dest_id,
                "dateStart": date_dmy,
                "dateEnd": "",
            },
        )
        if res.get("errorCode") == "S_SUCCESS":
            _cache_set(trip_cache_key, res)

    if res.get("errorCode") != "S_SUCCESS" or not res.get("data"):
        return []
    return [
        {
            "tripId": t.get("tripId"),
            "trainNo": str(t.get("trainNo", "")),
            "trainTypeNameTh": t.get("trainTypeNameTh", ""),
            "trainTypeNameEn": t.get("trainTypeNameEn", ""),
            "departureTime": t.get("departureTime", ""),
            "arrivalTime": t.get("arrivalTime", ""),
            "routeId": str(t.get("routeId", "")),
        }
        for t in res["data"]
    ]


@app.get("/api/v1/tracking/trains", tags=["Tracking"])
async def api_v1_tracking_trains(
    origin_id: str = Query(..., pattern=r"^\d{1,10}$"),
    dest_id: str = Query(..., pattern=r"^\d{1,10}$"),
    date: str = Query(..., description="YYYY-MM-DD"),
    _: str = Depends(verify_saas_access),
) -> Dict[str, Any]:
    try:
        dt = datetime.strptime(date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")
    loop = asyncio.get_running_loop()
    trains = await loop.run_in_executor(
        _executor, fetch_trips_fast_sync, origin_id, dest_id, dt.strftime("%d/%m/%Y")
    )
    return {"date": dt.strftime("%d/%m/%Y"), "trains": trains}


@app.get("/api/v1/stations", tags=["Stations"])
async def api_v1_stations(
    q: Optional[str] = Query(default=None, max_length=60, description="ค้นหาชื่อสถานี (ไทย/อังกฤษ) หรือรหัส"),
    line_id: Optional[str] = Query(default=None, pattern=r"^[1-4]$", description="กรองสาย (1=เหนือ, 2=อีสาน, 3=ตะวันออก, 4=ใต้)"),
    _: str = Depends(verify_saas_access),
) -> Dict[str, Any]:
    loop = asyncio.get_running_loop()
    stations = await loop.run_in_executor(_executor, fetch_stations_sync)
    if line_id:
        stations = [s for s in stations if s["lineId"] == line_id]
    if q:
        ql = q.strip().lower()
        stations = [
            s
            for s in stations
            if ql in s["nameTh"].lower()
            or ql in s["nameEn"].lower()
            or ql in s["codeTh"].lower()
            or ql in s["codeEn"].lower()
        ]
    return {"count": len(stations), "stations": stations}


@app.get("/api/v1/trains", tags=["Availability"])
async def api_v1_trains(
    origin_id: str = Query(..., pattern=r"^\d{1,10}$", description="รหัสสถานีต้นทาง (stationId)"),
    dest_id: str = Query(..., pattern=r"^\d{1,10}$", description="รหัสสถานีปลายทาง (stationId)"),
    date: str = Query(..., description="วันที่เดินทาง YYYY-MM-DD"),
    _: str = Depends(verify_saas_access),
) -> Dict[str, Any]:
    try:
        dt = datetime.strptime(date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")

    _stats_incr("timetable_views")
    loop = asyncio.get_running_loop()
    res = await loop.run_in_executor(
        _executor,
        scan_single_date_sync,
        dt.strftime("%d/%m/%Y"),
        origin_id,
        dest_id,
        "all",
        "all",
        "all",
        0,
        "",
    )
    return res


@app.get("/api/v1/availability", tags=["Availability"])
async def api_v1_availability(
    origin_id: str = Query(..., pattern=r"^\d{1,10}$", description="รหัสสถานีต้นทาง (stationId เช่น 1679 = กรุงเทพอภิวัฒน์)"),
    dest_id: str = Query(..., pattern=r"^\d{1,10}$", description="รหัสสถานีปลายทาง (stationId เช่น 74 = เชียงใหม่)"),
    start_date: str = Query(..., description="วันเริ่มต้น YYYY-MM-DD"),
    end_date: str = Query(..., description="วันสิ้นสุด YYYY-MM-DD (สูงสุด 7 วันต่อ 1 request)"),
    coach_class: str = Query("all", pattern=r"^(all|1|2|3)$", description="ชั้นโดยสาร: all, 1, 2, 3"),
    seat_type: str = Query("all", pattern=r"^(all|1|2)$", description="ประเภท: all, 1 (นอน), 2 (นั่ง)"),
    air_type: str = Query("all", pattern=r"^(all|1|2)$", description="ปรับอากาศ: all, 1 (แอร์), 2 (พัดลม)"),
    min_seats: int = Query(1, ge=1, le=20, description="จำนวนที่นั่งว่างขั้นต่ำ"),
    train_filter: str = Query("", max_length=50, description="กรองเลขขบวนหรือประเภท เช่น 9, 13, CNR"),
    _: str = Depends(verify_saas_access),
) -> Dict[str, Any]:
    try:
        dt_start = datetime.strptime(start_date, "%Y-%m-%d").date()
        dt_end = datetime.strptime(end_date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")

    _stats_incr("availability_searches")
    _stats_track_route(origin_id, dest_id)
    _stats_log_search(
        "api",
        origin_id,
        dest_id,
        start_date,
        end_date,
        coach_class,
        seat_type,
        air_type,
        min_seats,
        train_filter,
    )

    if dt_end < dt_start:
        dt_end = dt_start
    if (dt_end - dt_start).days > 6:
        raise HTTPException(
            status_code=400,
            detail="Date range per request cannot exceed 7 days. Split into multiple calls for longer ranges.",
        )

    dates: List[str] = []
    cur = dt_start
    while cur <= dt_end:
        dates.append(cur.strftime("%d/%m/%Y"))
        cur += timedelta(days=1)

    loop = asyncio.get_running_loop()
    tasks = [
        loop.run_in_executor(
            _executor,
            scan_single_date_sync,
            d,
            origin_id,
            dest_id,
            coach_class,
            seat_type,
            air_type,
            min_seats,
            train_filter,
        )
        for d in dates
    ]
    days_res = await asyncio.gather(*tasks)

    available_dates = [
        {
            "date": d["date"],
            "matchedTrains": d["matchedCount"],
            "totalAvailableSeats": sum(
                t["totalAvailableSeats"] for t in d["trains"]
            ),
        }
        for d in days_res
        if d["matchedCount"] > 0
    ]

    return {
        "query": {
            "origin_id": origin_id,
            "dest_id": dest_id,
            "start_date": start_date,
            "end_date": end_date,
            "coach_class": coach_class,
            "seat_type": seat_type,
            "air_type": air_type,
            "min_seats": min_seats,
            "train_filter": train_filter,
        },
        "summary": {
            "scannedDays": len(days_res),
            "availableDaysCount": len(available_dates),
            "availableDates": available_dates,
        },
        "days": days_res,
    }


# ---------------- Legacy / Streaming Endpoints ----------------


@app.get("/api/stations", include_in_schema=False)
async def get_stations() -> Dict[str, Any]:
    loop = asyncio.get_running_loop()
    stations = await loop.run_in_executor(_executor, fetch_stations_sync)
    return {"stations": stations}


@app.get("/api/search-stream", include_in_schema=False)
async def search_stream(
    origin_id: str = Query(..., pattern=r"^\d{1,10}$"),
    dest_id: str = Query(..., pattern=r"^\d{1,10}$"),
    start_date: str = Query(..., description="YYYY-MM-DD"),
    end_date: str = Query(..., description="YYYY-MM-DD"),
    coach_class: str = Query("all", pattern=r"^(all|1|2|3)$"),
    seat_type: str = Query("all", pattern=r"^(all|1|2)$"),
    air_type: str = Query("all", pattern=r"^(all|1|2)$"),
    min_seats: int = Query(1, ge=1, le=20),
    train_filter: str = Query("", max_length=50),
) -> StreamingResponse:
    try:
        dt_start = datetime.strptime(start_date, "%Y-%m-%d").date()
        dt_end = datetime.strptime(end_date, "%Y-%m-%d").date()
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date format. Use YYYY-MM-DD.")

    _stats_incr("availability_searches")
    _stats_track_route(origin_id, dest_id)
    _stats_log_search(
        "web",
        origin_id,
        dest_id,
        start_date,
        end_date,
        coach_class,
        seat_type,
        air_type,
        min_seats,
        train_filter,
    )
    if dt_end < dt_start:
        dt_end = dt_start
    if (dt_end - dt_start).days > 44:
        dt_end = dt_start + timedelta(days=44)

    dates: List[str] = []
    cur = dt_start
    while cur <= dt_end:
        dates.append(cur.strftime("%d/%m/%Y"))
        cur += timedelta(days=1)

    async def event_generator():
        loop = asyncio.get_running_loop()
        total = len(dates)
        yield f"data: {json.dumps({'type': 'start', 'total': total, 'dates': dates})}\n\n"

        batch_size = 4
        completed = 0
        for i in range(0, total, batch_size):
            batch = dates[i : i + batch_size]
            tasks = [
                loop.run_in_executor(
                    _executor,
                    scan_single_date_sync,
                    d,
                    origin_id,
                    dest_id,
                    coach_class,
                    seat_type,
                    air_type,
                    min_seats,
                    train_filter,
                )
                for d in batch
            ]
            results = await asyncio.gather(*tasks)
            for res in results:
                completed += 1
                payload = {
                    "type": "day",
                    "completed": completed,
                    "total": total,
                    "result": res,
                }
                yield f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"

        yield f"data: {json.dumps({'type': 'done', 'total': total})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
