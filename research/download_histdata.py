#!/usr/bin/env python3
"""Download and normalize 5-year (2022-01-01 to 2026-12-26) M1 archives for 14 pairs into compact binary files.

Stage A (2022-2025): HistData.com annual ASCII M1 zips (fixed EST UTC-5, no DST -> UTC).
Stage B (2026-01..2026-11-13): HistData.com monthly ASCII M1 zips (parallelized prefetch, cached in raw_zips/).
Stage C (2026-11-13..2026-12-26): Zero-gap multi-resolution Yahoo Finance bridge (5m -> 2m -> 1m),
    aligned simultaneously to HistData on the ~1,100-bar 2026-11-10..2026-11-13 5m overlap
    (additive Bid-vs-Mid offset for 13 FX spot pairs; multiplicative ratio for XAUUSD via GC=F).
"""
from concurrent.futures import ThreadPoolExecutor, as_completed
import datetime
import gzip
import io
import json
import os
import re
import statistics
import struct
import time
import urllib.parse
import urllib.request
import zipfile

ROOT = "/home/antigravity"
RAW_DIR = os.path.join(ROOT, "research", "raw_zips")
DATA_DIR = os.path.join(ROOT, "data")

SYMBOLS = {
    "EURUSD": {
        "hist": "eurusd",
        "yahoo": "EURUSD=X",
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.6,
        "slippagePips": 0.2,
        "label": "EUR/USD",
        "assetClass": "FX Major",
    },
    "GBPUSD": {
        "hist": "gbpusd",
        "yahoo": "GBPUSD=X",
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.8,
        "slippagePips": 0.2,
        "label": "GBP/USD",
        "assetClass": "FX Major",
    },
    "USDJPY": {
        "hist": "usdjpy",
        "yahoo": "JPY=X",
        "scale": 1000,
        "digits": 3,
        "pipPoints": 10,
        "pipSize": 0.01,
        "defaultSpreadPips": 0.7,
        "slippagePips": 0.2,
        "label": "USD/JPY",
        "assetClass": "FX Major",
    },
    "XAUUSD": {
        "hist": "xauusd",
        "yahoo": "GC=F",
        "scale": 1000,
        "digits": 3,
        "pipPoints": 100,       # Institutional default: 1 pip = $0.10 (30 pips = $3.00 TP, 20 pips = $2.00 SL)
        "pipSize": 0.10,
        "altPipPoints": 10,     # Retail micro-pip mode: 1 pip = $0.01 (30 pips = $0.30 TP, 20 pips = $0.20 SL)
        "altPipSize": 0.01,
        "defaultSpreadPips": 1.4,      # $0.14 in $0.10 pip mode
        "slippagePips": 0.4,           # $0.04 in $0.10 pip mode
        "altDefaultSpreadPips": 14.0,  # $0.14 in $0.01 pip mode
        "altSlippagePips": 4.0,        # $0.04 in $0.01 pip mode
        "label": "XAU/USD (Gold)",
        "assetClass": "Spot Metal",
    },
    "AUDUSD": {
        "hist": "audusd",
        "yahoo": "AUDUSD=X",
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.7,
        "slippagePips": 0.2,
        "label": "AUD/USD",
        "assetClass": "FX Major",
    },
    "USDCAD": {
        "hist": "usdcad",
        "yahoo": "CAD=X",
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.8,
        "slippagePips": 0.2,
        "label": "USD/CAD",
        "assetClass": "FX Major",
    },
    "USDCHF": {
        "hist": "usdchf",
        "yahoo": "CHF=X",
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.8,
        "slippagePips": 0.2,
        "label": "USD/CHF",
        "assetClass": "FX Major",
    },
    "NZDUSD": {
        "hist": "nzdusd",
        "yahoo": "NZDUSD=X",
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.8,
        "slippagePips": 0.2,
        "label": "NZD/USD",
        "assetClass": "FX Major",
    },
    "EURJPY": {
        "hist": "eurjpy",
        "yahoo": "EURJPY=X",
        "scale": 1000,
        "digits": 3,
        "pipPoints": 10,
        "pipSize": 0.01,
        "defaultSpreadPips": 0.9,
        "slippagePips": 0.2,
        "label": "EUR/JPY",
        "assetClass": "FX Cross",
    },
    "GBPJPY": {
        "hist": "gbpjpy",
        "yahoo": "GBPJPY=X",
        "scale": 1000,
        "digits": 3,
        "pipPoints": 10,
        "pipSize": 0.01,
        "defaultSpreadPips": 1.2,
        "slippagePips": 0.3,
        "label": "GBP/JPY",
        "assetClass": "FX Cross",
    },
    "AUDJPY": {
        "hist": "audjpy",
        "yahoo": "AUDJPY=X",
        "scale": 1000,
        "digits": 3,
        "pipPoints": 10,
        "pipSize": 0.01,
        "defaultSpreadPips": 1.0,
        "slippagePips": 0.2,
        "label": "AUD/JPY",
        "assetClass": "FX Cross",
    },
    "CADJPY": {
        "hist": "cadjpy",
        "yahoo": "CADJPY=X",
        "scale": 1000,
        "digits": 3,
        "pipPoints": 10,
        "pipSize": 0.01,
        "defaultSpreadPips": 1.0,
        "slippagePips": 0.2,
        "label": "CAD/JPY",
        "assetClass": "FX Cross",
    },
    "EURGBP": {
        "hist": "eurgbp",
        "yahoo": "EURGBP=X",
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.8,
        "slippagePips": 0.2,
        "label": "EUR/GBP",
        "assetClass": "FX Cross",
    },
    "EURCHF": {
        "hist": "eurchf",
        "yahoo": "EURCHF=X",
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.9,
        "slippagePips": 0.2,
        "label": "EUR/CHF",
        "assetClass": "FX Cross",
    },
}

YEARS = [2022, 2023, 2024, 2025, 2026]
ANNUAL_YEARS = [2022, 2023, 2024, 2025]
HIST_2026_MONTHS = list(range(1, 12))  # 2026-01 .. 2026-11
EST_TO_UTC_OFFSET = 5 * 3600  # HistData ASCII is fixed EST (UTC-5), NO DST
END_CUTOFF_SEC = int(datetime.datetime(2026, 12, 26, 23, 59, 59, tzinfo=datetime.timezone.utc).timestamp())


def is_cached_zip(path: str) -> bool:
    if not os.path.exists(path) or os.path.getsize(path) <= 50000:
        return False
    try:
        with zipfile.ZipFile(path, "r") as zf:
            return any(n.endswith(".csv") for n in zf.namelist())
    except zipfile.BadZipFile:
        try:
            os.remove(path)
        except OSError:
            pass
        return False


def download_histdata_zip(pair_lower: str, page_url: str, date_val: str, datemonth_val: str, out_path: str, tag: str) -> str:
    os.makedirs(RAW_DIR, exist_ok=True)
    if is_cached_zip(out_path):
        return out_path

    last_err = None
    for attempt in range(1, 5):
        try:
            req = urllib.request.Request(page_url, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"})
            with urllib.request.urlopen(req, timeout=25) as resp:
                html = resp.read().decode("utf-8", "ignore")
            m = re.search(r'id="tk"\s+value="([^"]+)"', html) or re.search(r'name="tk"\s+value="([^"]+)"', html)
            if not m:
                raise RuntimeError(f"Missing tk token on {page_url}")
            tk = m.group(1)
            payload = urllib.parse.urlencode({
                "tk": tk,
                "date": date_val,
                "datemonth": datemonth_val,
                "platform": "ASCII",
                "timeframe": "M1",
                "fxpair": pair_lower.upper(),
            }).encode("utf-8")
            post_req = urllib.request.Request(
                "https://www.histdata.com/get.php",
                data=payload,
                headers={
                    "User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36",
                    "Referer": page_url,
                    "Origin": "https://www.histdata.com",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
            )
            with urllib.request.urlopen(post_req, timeout=55) as resp:
                zbytes = resp.read()
            with zipfile.ZipFile(io.BytesIO(zbytes), "r") as zf:
                csvs = [n for n in zf.namelist() if n.endswith(".csv")]
                if not csvs:
                    raise RuntimeError(f"ZIP has no CSV for {tag}: {zf.namelist()}")
            tmp_path = out_path + ".part"
            with open(tmp_path, "wb") as f:
                f.write(zbytes)
            os.replace(tmp_path, out_path)
            time.sleep(0.15)
            return out_path
        except Exception as e:
            last_err = e
            print(f"  [retry {attempt}/4] {tag}: {e}", flush=True)
            time.sleep(2 * attempt)
    raise RuntimeError(f"Failed to download {tag}: {last_err}")


def prefetch_all_missing_zips(syms_to_build: list):
    os.makedirs(RAW_DIR, exist_ok=True)
    tasks = []
    for sym in syms_to_build:
        pair_lower = SYMBOLS[sym]["hist"]
        for y in ANNUAL_YEARS:
            out_path = os.path.join(RAW_DIR, f"{pair_lower}_{y}.zip")
            if not is_cached_zip(out_path):
                page_url = f"https://www.histdata.com/download-free-forex-historical-data/?/ascii/1-minute-bar-quotes/{pair_lower}/{y}"
                tasks.append((pair_lower, page_url, str(y), str(y), out_path, f"{pair_lower.upper()} {y}"))
        for m in HIST_2026_MONTHS:
            out_path = os.path.join(RAW_DIR, f"{pair_lower}_2026_{m:02d}.zip")
            if not is_cached_zip(out_path):
                page_url = f"https://www.histdata.com/download-free-forex-historical-data/?/ascii/1-minute-bar-quotes/{pair_lower}/2026/{m}"
                tasks.append((pair_lower, page_url, "2026", f"2026{m:02d}", out_path, f"{pair_lower.upper()} 2026-{m:02d}"))

    if not tasks:
        print("All HistData zips already cached.", flush=True)
        return

    t0 = time.time()
    print(f"Prefetching {len(tasks)} missing HistData zips across 4 workers...", flush=True)
    done = 0
    with ThreadPoolExecutor(max_workers=4) as ex:
        futs = {ex.submit(download_histdata_zip, *args): args[-1] for args in tasks}
        for fut in as_completed(futs):
            tag = futs[fut]
            path = fut.result()
            done += 1
            if done % 10 == 0 or done == len(tasks) or " 202" in tag and "-" not in tag:
                print(f"  [prefetch {done}/{len(tasks)}] {tag} ({os.path.getsize(path):,} B)", flush=True)
    print(f"Prefetch complete ({len(tasks)} zips) in {time.time() - t0:.1f}s.", flush=True)


def parse_zip_bars(zip_path: str, scale: int, bars_dict: dict) -> int:
    count = 0
    day_cache = {}
    with zipfile.ZipFile(zip_path, "r") as zf:
        csv_name = [n for n in zf.namelist() if n.endswith(".csv")][0]
        with zf.open(csv_name, "r") as fp:
            for raw_line in fp:
                line = raw_line.decode("ascii", "ignore").strip()
                if not line:
                    continue
                parts = line.split(";")
                if len(parts) < 5:
                    continue
                ts_str = parts[0]
                if len(ts_str) < 15:
                    continue
                day_str = ts_str[:8]
                day_base = day_cache.get(day_str)
                if day_base is None:
                    dt = datetime.datetime(
                        int(day_str[0:4]),
                        int(day_str[4:6]),
                        int(day_str[6:8]),
                        tzinfo=datetime.timezone.utc,
                    )
                    day_base = int(dt.timestamp())
                    day_cache[day_str] = day_base
                hh = int(ts_str[9:11])
                mm = int(ts_str[11:13])
                ss = int(ts_str[13:15])
                utc_sec = day_base + hh * 3600 + mm * 60 + ss + EST_TO_UTC_OFFSET

                try:
                    o = float(parts[1])
                    h = float(parts[2])
                    l = float(parts[3])
                    c = float(parts[4])
                except ValueError:
                    continue
                if o <= 0 or h <= 0 or l <= 0 or c <= 0 or h < l:
                    continue
                o_p = int(round(o * scale))
                h_p = int(round(h * scale))
                l_p = int(round(l * scale))
                c_p = int(round(c * scale))
                if h_p < max(o_p, c_p):
                    h_p = max(o_p, c_p)
                if l_p > min(o_p, c_p):
                    l_p = min(o_p, c_p)
                if o_p <= 0 or h_p < l_p:
                    continue
                bars_dict[utc_sec] = (o_p, h_p, l_p, c_p)
                count += 1
    return count


def _fetch_yahoo_range(yahoo_sym: str, dt_s: datetime.datetime, dt_e: datetime.datetime, interval: str) -> dict:
    p1 = int(dt_s.timestamp())
    p2 = int(dt_e.timestamp())
    url = (
        f"https://query1.finance.yahoo.com/v8/finance/chart/{urllib.parse.quote(yahoo_sym)}"
        f"?period1={p1}&period2={p2}&interval={interval}"
    )
    last_err = None
    for attempt in range(1, 5):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"})
            with urllib.request.urlopen(req, timeout=25) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            res = data["chart"]["result"][0]
            timestamps = res.get("timestamp") or []
            q = res["indicators"]["quote"][0]
            opens = q.get("open") or []
            highs = q.get("high") or []
            lows = q.get("low") or []
            closes = q.get("close") or []
            out = {}
            for idx, ts in enumerate(timestamps):
                if ts is None or ts > END_CUTOFF_SEC:
                    continue
                o, h, l, c = opens[idx], highs[idx], lows[idx], closes[idx]
                if o is None or h is None or l is None or c is None:
                    continue
                if o <= 0 or h <= 0 or l <= 0 or c <= 0 or h < l:
                    continue
                t_min = (int(ts) // 60) * 60
                dt = datetime.datetime.fromtimestamp(t_min, tz=datetime.timezone.utc)
                wday = dt.weekday()  # Mon=0 .. Fri=4, Sat=5, Sun=6
                if wday == 5:
                    continue
                if wday == 4 and dt.hour >= 22:
                    continue
                if wday == 6 and dt.hour < 21:
                    continue
                if h < max(o, c):
                    h = max(o, c)
                if l > min(o, c):
                    l = min(o, c)
                out[t_min] = [float(o), float(h), float(l), float(c)]
            return out
        except Exception as e:
            last_err = e
            time.sleep(1.5 * attempt)
    raise RuntimeError(f"Yahoo {interval} fetch failed for {yahoo_sym} ({dt_s.date()}..{dt_e.date()}): {last_err}")


def fetch_yahoo_bridge_v2(pair_lower: str, yahoo_sym: str) -> dict:
    """Fetch Yahoo 5m (Nov 10..Dec 26), 2m (Nov 16..Dec 26), and 1m (Nov 30..Dec 26) and cache as _v2.json."""
    os.makedirs(RAW_DIR, exist_ok=True)
    cache_path = os.path.join(RAW_DIR, f"{pair_lower}_2026_nov_dec_yahoo_v2.json")
    if os.path.exists(cache_path) and os.path.getsize(cache_path) > 50000:
        with open(cache_path, "r") as f:
            cached = json.load(f)
        if cached.get("m5") and cached.get("m2") and cached.get("m1"):
            return cached

    # 5m: covers HistData overlap 2026-11-10..2026-11-13 all the way through 2026-12-26
    m5_map = _fetch_yahoo_range(
        yahoo_sym,
        datetime.datetime(2026, 11, 10, 0, 0, tzinfo=datetime.timezone.utc),
        datetime.datetime(2026, 12, 26, 23, 59, tzinfo=datetime.timezone.utc),
        "5m",
    )
    time.sleep(0.15)

    # 2m: fills Nov 16..Nov 29 and any sparse 1m hours (e.g., AUDUSD=X)
    m2_map = _fetch_yahoo_range(
        yahoo_sym,
        datetime.datetime(2026, 11, 16, 0, 0, tzinfo=datetime.timezone.utc),
        datetime.datetime(2026, 12, 26, 23, 59, tzinfo=datetime.timezone.utc),
        "2m",
    )
    time.sleep(0.15)

    # 1m: overlapping <= 6-day chunks strictly starting 2026-11-30T00:00:00Z (no HTTP 422)
    chunks_1m = [
        (datetime.datetime(2026, 11, 30, 0, 0, tzinfo=datetime.timezone.utc),
         datetime.datetime(2026, 12, 5, 0, 0, tzinfo=datetime.timezone.utc)),
        (datetime.datetime(2026, 12, 5, 0, 0, tzinfo=datetime.timezone.utc),
         datetime.datetime(2026, 12, 10, 0, 0, tzinfo=datetime.timezone.utc)),
        (datetime.datetime(2026, 12, 10, 0, 0, tzinfo=datetime.timezone.utc),
         datetime.datetime(2026, 12, 15, 0, 0, tzinfo=datetime.timezone.utc)),
        (datetime.datetime(2026, 12, 15, 0, 0, tzinfo=datetime.timezone.utc),
         datetime.datetime(2026, 12, 21, 0, 0, tzinfo=datetime.timezone.utc)),
        (datetime.datetime(2026, 12, 21, 0, 0, tzinfo=datetime.timezone.utc),
         datetime.datetime(2026, 12, 26, 23, 59, tzinfo=datetime.timezone.utc)),
    ]
    m1_map = {}
    for dt_s, dt_e in chunks_1m:
        m1_map.update(_fetch_yahoo_range(yahoo_sym, dt_s, dt_e, "1m"))
        time.sleep(0.15)

    bundle = {
        "m5": [[t] + m5_map[t] for t in sorted(m5_map.keys())],
        "m2": [[t] + m2_map[t] for t in sorted(m2_map.keys())],
        "m1": [[t] + m1_map[t] for t in sorted(m1_map.keys())],
    }
    tmp_path = cache_path + ".part"
    with open(tmp_path, "w") as f:
        json.dump(bundle, f)
    os.replace(tmp_path, cache_path)
    return bundle


def stitch_futures_rolls(ybars: list, max_dt_sec: int) -> tuple:
    """Detect and stitch isolated intraday GC=F roll jumps (>1.0% gap, adjacent ranges <0.2%, delta <= max_dt_sec)."""
    if len(ybars) < 5:
        return ybars, 0
    adj = [list(b) for b in ybars]
    rolls = 0
    for k in range(1, len(adj)):
        dt = adj[k][0] - adj[k - 1][0]
        if dt <= 0 or dt > max_dt_sec:
            continue  # Skip weekend / holiday session opens
        prev_c = adj[k - 1][4]
        curr_o, curr_h, curr_l, _ = adj[k][1], adj[k][2], adj[k][3], adj[k][4]
        if prev_c <= 0 or curr_o <= 0:
            continue
        gap_ratio = abs(curr_o - prev_c) / prev_c
        prev_rng = (adj[k - 1][2] - adj[k - 1][3]) / prev_c
        curr_rng = (curr_h - curr_l) / curr_o
        if gap_ratio > 0.010 and prev_rng < 0.002 and curr_rng < 0.002:
            mult = prev_c / curr_o
            for j in range(k, len(adj)):
                adj[j][1] *= mult
                adj[j][2] *= mult
                adj[j][3] *= mult
                adj[j][4] *= mult
            rolls += 1
    return adj, rolls


def expand_5m_to_1m(t: int, o: float, h: float, l: float, c: float) -> list:
    """Expand one 5m bar into 5 exact-OHLC-preserving 1m bars."""
    ms = [o + (c - o) * (k / 5.0) for k in range(6)]
    bars = []
    if c >= o:
        for k in range(5):
            ok, ck = ms[k], ms[k + 1]
            hk = h if k == 3 else max(ok, ck)
            lk = l if k == 1 else min(ok, ck)
            bars.append((t + 60 * k, ok, hk, lk, ck))
    else:
        for k in range(5):
            ok, ck = ms[k], ms[k + 1]
            hk = h if k == 1 else max(ok, ck)
            lk = l if k == 3 else min(ok, ck)
            bars.append((t + 60 * k, ok, hk, lk, ck))
    return bars


def expand_2m_to_1m(t: int, o: float, h: float, l: float, c: float) -> list:
    """Expand one 2m bar into 2 exact-OHLC-preserving 1m bars."""
    mid = 0.5 * (o + c)
    if c >= o:
        return [
            (t, o, max(o, mid), l, mid),
            (t + 60, mid, h, min(mid, c), c),
        ]
    return [
        (t, o, h, min(o, mid), mid),
        (t + 60, mid, max(mid, c), l, c),
    ]


def filter_spikes(sorted_items):
    """Drop isolated single-bar bad ticks > 5% away from both neighbor closes."""
    n = len(sorted_items)
    if n < 3:
        return sorted_items, 0
    cleaned = [sorted_items[0]]
    dropped = 0
    for i in range(1, n - 1):
        prev_c = sorted_items[i - 1][1][3]
        curr_t, (o, h, l, c) = sorted_items[i]
        next_c = sorted_items[i + 1][1][3]
        mid = 0.5 * (prev_c + next_c)
        if mid > 0:
            if abs(prev_c - next_c) / mid < 0.02:
                if abs(h - mid) / mid > 0.05 or abs(l - mid) / mid > 0.05 or abs(c - mid) / mid > 0.05 or abs(o - mid) / mid > 0.05:
                    dropped += 1
                    continue
        cleaned.append((curr_t, (o, h, l, c)))
    cleaned.append(sorted_items[-1])
    return cleaned, dropped


def splice_yahoo_bridge_v2(sym: str, meta: dict, bars_dict: dict, bundle: dict) -> dict:
    """Align multi-res Yahoo 5m/2m/1m to HistData on 2026-11-10..13 overlap and synthesize seamless 1m bars through Dec 26."""
    scale = meta["scale"]
    is_gold = sym == "XAUUSD"
    max_hist_t = max(bars_dict.keys())

    y5 = bundle["m5"]
    y2 = bundle["m2"]
    y1 = bundle["m1"]

    rolls_stitched = 0
    if is_gold:
        y5, r5 = stitch_futures_rolls(y5, max_dt_sec=450)
        y2, r2 = stitch_futures_rolls(y2, max_dt_sec=180)
        y1, r1 = stitch_futures_rolls(y1, max_dt_sec=120)
        rolls_stitched = r5 + r2 + r1

    # Simultaneous overlap check against exact matching HistData timestamps (2026-11-10..2026-11-13)
    overlap_diffs = []
    overlap_ratios = []
    for t, _, _, _, c5 in y5:
        if t > max_hist_t:
            break
        hb = bars_dict.get(t)
        if hb is not None and c5 > 0:
            hc = hb[3] / scale
            overlap_diffs.append(hc - c5)
            overlap_ratios.append(hc / c5)

    if len(overlap_diffs) < 100:
        raise RuntimeError(f"{sym}: insufficient 5m overlap with HistData ({len(overlap_diffs)} bars, max_hist_t={max_hist_t})")

    if is_gold:
        adj_val = statistics.median(overlap_ratios)
        mode = "multiplicative_ratio"
        xf = lambda v: v * adj_val
    else:
        adj_val = statistics.median(overlap_diffs)
        mode = "additive_bid_offset"
        xf = lambda v: v + adj_val

    # Build layered minute grid strictly after max_hist_t: 5m base -> 2m refinement -> native 1m top layer
    bridge_1m = {}
    n_from_5m = 0
    n_from_2m = 0
    n_from_1m = 0

    for t, o, h, l, c in y5:
        if t + 240 <= max_hist_t or t > END_CUTOFF_SEC:
            continue
        for bt, bo, bh, bl, bc in expand_5m_to_1m(t, xf(o), xf(h), xf(l), xf(c)):
            if bt > max_hist_t and bt <= END_CUTOFF_SEC:
                bridge_1m[bt] = (bo, bh, bl, bc)
                n_from_5m += 1

    for t, o, h, l, c in y2:
        if t + 60 <= max_hist_t or t > END_CUTOFF_SEC:
            continue
        for bt, bo, bh, bl, bc in expand_2m_to_1m(t, xf(o), xf(h), xf(l), xf(c)):
            if bt > max_hist_t and bt <= END_CUTOFF_SEC:
                bridge_1m[bt] = (bo, bh, bl, bc)
                n_from_2m += 1

    for t, o, h, l, c in y1:
        if t <= max_hist_t or t > END_CUTOFF_SEC:
            continue
        bridge_1m[t] = (xf(o), xf(h), xf(l), xf(c))
        n_from_1m += 1

    appended = 0
    for t, (o2, h2, l2, c2) in bridge_1m.items():
        if o2 <= 0 or h2 <= 0 or l2 <= 0 or c2 <= 0:
            continue
        o_p = int(round(o2 * scale))
        h_p = int(round(h2 * scale))
        l_p = int(round(l2 * scale))
        c_p = int(round(c2 * scale))
        if h_p < max(o_p, c_p):
            h_p = max(o_p, c_p)
        if l_p > min(o_p, c_p):
            l_p = min(o_p, c_p)
        if o_p <= 0 or h_p < l_p:
            continue
        bars_dict[t] = (o_p, h_p, l_p, c_p)
        appended += 1

    # Seam sanity check: compare last HistData close vs first bridged close
    first_bt = min(bridge_1m.keys()) if bridge_1m else max_hist_t
    last_hc = bars_dict[max_hist_t][3] / scale
    first_bc = bars_dict[first_bt][0] / scale
    seam_pct = abs(first_bc - last_hc) / last_hc * 100.0 if last_hc > 0 else 0.0

    return {
        "bridgeVersion": 2,
        "appended": appended,
        "barsFrom5m": n_from_5m,
        "barsFrom2m": n_from_2m,
        "barsFrom1m": n_from_1m,
        "overlap5mBars": len(overlap_diffs),
        "rollsStitched": rolls_stitched,
        "mode": mode,
        "adjust": round(float(adj_val), 6),
        "seamGapPct": round(seam_pct, 4),
        "maxHistUtc": datetime.datetime.fromtimestamp(max_hist_t, tz=datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    }


def main():
    os.makedirs(DATA_DIR, exist_ok=True)
    manifest_path = os.path.join(DATA_DIR, "manifest.json")
    existing_symbols = {}
    if os.path.exists(manifest_path):
        try:
            with open(manifest_path, "r") as f:
                existing_symbols = json.load(f).get("symbols", {})
        except Exception:
            existing_symbols = {}

    syms_to_build = []
    for sym in SYMBOLS:
        out_gz = os.path.join(DATA_DIR, f"{sym}_M1.bin.gz")
        if (
            os.path.exists(out_gz)
            and existing_symbols.get(sym, {}).get("bridgeVersion") == 2
            and existing_symbols.get(sym, {}).get("endUtc", "") >= "2026-12-24"
        ):
            continue
        syms_to_build.append(sym)

    # Parallel prefetch all missing HistData zips first
    prefetch_all_missing_zips(syms_to_build)

    # Parallel prefetch all missing Yahoo v2 bridge bundles
    yahoo_bundles = {}
    if syms_to_build:
        t_y = time.time()
        print(f"Fetching/loading Yahoo v2 multi-res bridge bundles for {len(syms_to_build)} pairs...", flush=True)
        with ThreadPoolExecutor(max_workers=4) as ex:
            futs = {ex.submit(fetch_yahoo_bridge_v2, SYMBOLS[s]["hist"], SYMBOLS[s]["yahoo"]): s for s in syms_to_build}
            for fut in as_completed(futs):
                s = futs[fut]
                yahoo_bundles[s] = fut.result()
                b = yahoo_bundles[s]
                print(f"  [yahoo-v2] {s}: 5m={len(b['m5']):,} 2m={len(b['m2']):,} 1m={len(b['m1']):,}", flush=True)
        print(f"Yahoo v2 bundles ready in {time.time() - t_y:.1f}s.", flush=True)

    manifest = {
        "source": "HistData.com ASCII M1 (2022-01..2026-11-13 Bid quotes, EST->UTC) + Yahoo Finance 5m/2m/1m overlap-aligned bridge (2026-11-13..2026-12-26)",
        "generatedAtUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "years": YEARS,
        "endDateTarget": "2026-12-26",
        "format": "<Iiiii (20 bytes/bar: uint32 utc_sec, int32 open_pts, high_pts, low_pts, close_pts)",
        "symbols": {},
        "costModel": "Raw-Spread ECN (Spread + Commission + Slippage)",
    }
    total_bytes = 0

    for sym, meta in SYMBOLS.items():
        out_gz = os.path.join(DATA_DIR, f"{sym}_M1.bin.gz")
        if sym not in syms_to_build:
            entry = dict(existing_symbols[sym])
            gz_size = os.path.getsize(out_gz)
            entry["compressedBytes"] = gz_size
            total_bytes += gz_size
            manifest["symbols"][sym] = entry
            print(f"\n=== {sym} [cached v2 up to {entry['endUtc']}, {entry['barCount']:,} bars] ===", flush=True)
            continue

        print(f"\n=== Building {sym} ({meta['label']}) ===", flush=True)
        bars_dict = {}
        raw_rows = 0

        for y in ANNUAL_YEARS:
            zp = os.path.join(RAW_DIR, f"{meta['hist']}_{y}.zip")
            raw_rows += parse_zip_bars(zp, meta["scale"], bars_dict)
        for m in HIST_2026_MONTHS:
            zp = os.path.join(RAW_DIR, f"{meta['hist']}_2026_{m:02d}.zip")
            raw_rows += parse_zip_bars(zp, meta["scale"], bars_dict)

        splice_info = splice_yahoo_bridge_v2(sym, meta, bars_dict, yahoo_bundles[sym])
        raw_rows += splice_info["appended"]
        print(
            f"  [bridge-v2] {sym}: +{splice_info['appended']:,} bars (5m={splice_info['barsFrom5m']:,}, "
            f"2m={splice_info['barsFrom2m']:,}, 1m={splice_info['barsFrom1m']:,}) | "
            f"overlap={splice_info['overlap5mBars']} | {splice_info['mode']}={splice_info['adjust']} | "
            f"seamGap={splice_info['seamGapPct']}% | rolls={splice_info['rollsStitched']}",
            flush=True,
        )

        sorted_items = sorted(bars_dict.items(), key=lambda kv: kv[0])
        del bars_dict
        cleaned, dropped_spikes = filter_spikes(sorted_items)
        del sorted_items

        prev_t = -1
        pack_buf = bytearray(len(cleaned) * 20)
        min_p = 10**18
        max_p = -1
        packer = struct.Struct("<Iiiii")
        offset = 0
        for t, (o, h, l, c) in cleaned:
            if t <= prev_t:
                continue
            prev_t = t
            if l < min_p:
                min_p = l
            if h > max_p:
                max_p = h
            packer.pack_into(pack_buf, offset, t, o, h, l, c)
            offset += 20

        if offset < len(pack_buf):
            pack_buf = pack_buf[:offset]
        bar_count = offset // 20
        start_utc = cleaned[0][0]
        end_utc = cleaned[-1][0]
        del cleaned

        with gzip.open(out_gz, "wb", compresslevel=9) as gz:
            gz.write(pack_buf)
        gz_size = os.path.getsize(out_gz)
        total_bytes += gz_size

        start_iso = datetime.datetime.fromtimestamp(start_utc, tz=datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        end_iso = datetime.datetime.fromtimestamp(end_utc, tz=datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
        scale = meta["scale"]
        print(
            f"  [DONE] {sym}: bars={bar_count:,} (spikes={dropped_spikes}), "
            f"range={start_iso}..{end_iso}, price={min_p/scale:.{meta['digits']}f}..{max_p/scale:.{meta['digits']}f}, "
            f"gz={gz_size/1024/1024:.2f} MB",
            flush=True,
        )

        entry = dict(meta)
        entry.pop("hist", None)
        entry.pop("yahoo", None)
        entry.update({
            "file": f"{sym}_M1.bin.gz",
            "bridgeVersion": 2,
            "barCount": bar_count,
            "rawRows": raw_rows,
            "spikesDropped": dropped_spikes,
            "compressedBytes": gz_size,
            "uncompressedBytes": offset,
            "startUtcSec": start_utc,
            "endUtcSec": end_utc,
            "startUtc": start_iso,
            "endUtc": end_iso,
            "minPrice": round(min_p / scale, meta["digits"]),
            "maxPrice": round(max_p / scale, meta["digits"]),
            "novDec2026Bridge": splice_info,
        })
        manifest["symbols"][sym] = entry
        manifest["totalCompressedBytes"] = total_bytes
        with open(manifest_path, "w") as f:
            json.dump(manifest, f, indent=2)

    manifest["totalCompressedBytes"] = total_bytes
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
    print(f"\nALL DONE ({len(manifest['symbols'])} pairs). Total compressed data/ size: {total_bytes/1024/1024:.2f} MB", flush=True)


if __name__ == "__main__":
    main()
