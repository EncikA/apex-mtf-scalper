#!/usr/bin/env python3
"""Download and normalize 4-year (2022-2025) HistData ASCII M1 archives into compact binary files."""
import datetime
import gzip
import io
import json
import os
import re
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
        "scale": 100000,
        "digits": 5,
        "pipPoints": 10,
        "pipSize": 0.0001,
        "defaultSpreadPips": 0.8,
        "slippagePips": 0.2,
        "label": "USD/CHF",
        "assetClass": "FX Major",
    },
    "EURJPY": {
        "hist": "eurjpy",
        "scale": 1000,
        "digits": 3,
        "pipPoints": 10,
        "pipSize": 0.01,
        "defaultSpreadPips": 0.9,
        "slippagePips": 0.2,
        "label": "EUR/JPY",
        "assetClass": "FX Cross",
    },
}

YEARS = [2022, 2023, 2024, 2025]
EST_TO_UTC_OFFSET = 5 * 3600  # HistData ASCII is fixed EST (UTC-5), NO DST


def download_year_zip(pair_lower: str, year: int) -> str:
    os.makedirs(RAW_DIR, exist_ok=True)
    out_path = os.path.join(RAW_DIR, f"{pair_lower}_{year}.zip")
    if os.path.exists(out_path) and os.path.getsize(out_path) > 100000:
        try:
            with zipfile.ZipFile(out_path, "r") as zf:
                if any(n.endswith(".csv") for n in zf.namelist()):
                    print(f"  [cached] {pair_lower.upper()} {year} ({os.path.getsize(out_path)} B)", flush=True)
                    return out_path
        except zipfile.BadZipFile:
            os.remove(out_path)

    page_url = f"https://www.histdata.com/download-free-forex-historical-data/?/ascii/1-minute-bar-quotes/{pair_lower}/{year}"
    last_err = None
    for attempt in range(1, 5):
        try:
            req = urllib.request.Request(page_url, headers={"User-Agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                html = resp.read().decode("utf-8", "ignore")
            m = re.search(r'id="tk"\s+value="([^"]+)"', html) or re.search(r'name="tk"\s+value="([^"]+)"', html)
            if not m:
                raise RuntimeError(f"Missing tk token on {page_url}")
            tk = m.group(1)
            payload = urllib.parse.urlencode({
                "tk": tk,
                "date": str(year),
                "datemonth": str(year),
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
            with urllib.request.urlopen(post_req, timeout=45) as resp:
                zbytes = resp.read()
            with zipfile.ZipFile(io.BytesIO(zbytes), "r") as zf:
                csvs = [n for n in zf.namelist() if n.endswith(".csv")]
                if not csvs:
                    raise RuntimeError(f"ZIP has no CSV for {pair_lower} {year}: {zf.namelist()}")
            with open(out_path, "wb") as f:
                f.write(zbytes)
            print(f"  [downloaded] {pair_lower.upper()} {year} ({len(zbytes)} B)", flush=True)
            return out_path
        except Exception as e:
            last_err = e
            print(f"  [retry {attempt}/4] {pair_lower.upper()} {year}: {e}", flush=True)
            time.sleep(2 * attempt)
    raise RuntimeError(f"Failed to download {pair_lower} {year}: {last_err}")


def parse_zip_bars(zip_path: str, scale: int, bars_dict: dict) -> int:
    count = 0
    # Fast timestamp parser cache by date string YYYYMMDD -> epoch midnight UTC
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
                # Clamp high/low consistency after rounding
                if h_p < max(o_p, c_p):
                    h_p = max(o_p, c_p)
                if l_p > min(o_p, c_p):
                    l_p = min(o_p, c_p)
                if o_p <= 0 or h_p < l_p:
                    continue
                bars_dict[utc_sec] = (o_p, h_p, l_p, c_p)
                count += 1
    return count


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
            # Check if bar extreme deviates > 5% from median neighbor AND neighbors agree within 2%
            if abs(prev_c - next_c) / mid < 0.02:
                if abs(h - mid) / mid > 0.05 or abs(l - mid) / mid > 0.05 or abs(c - mid) / mid > 0.05 or abs(o - mid) / mid > 0.05:
                    dropped += 1
                    continue
        cleaned.append((curr_t, (o, h, l, c)))
    cleaned.append(sorted_items[-1])
    return cleaned, dropped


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

    manifest = {
        "source": "HistData.com ASCII M1 (Bid quotes, EST UTC-5 no DST normalized to UTC)",
        "generatedAtUtc": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "years": YEARS,
        "format": "<Iiiii (20 bytes/bar: uint32 utc_sec, int32 open_pts, high_pts, low_pts, close_pts)",
        "symbols": {},
        "costModel": "Raw-Spread ECN (Spread + Commission + Slippage)",
    }
    total_bytes = 0

    for sym, meta in SYMBOLS.items():
        out_gz = os.path.join(DATA_DIR, f"{sym}_M1.bin.gz")
        if os.path.exists(out_gz) and sym in existing_symbols:
            entry = dict(existing_symbols[sym])
            gz_size = os.path.getsize(out_gz)
            entry["compressedBytes"] = gz_size
            total_bytes += gz_size
            manifest["symbols"][sym] = entry
            print(f"\n=== {sym} ({meta['label']}) [cached in data/, {entry['barCount']:,} bars, {gz_size/1024/1024:.2f} MB] ===", flush=True)
            continue

        print(f"\n=== {sym} ({meta['label']}) ===", flush=True)
        bars_dict = {}
        raw_rows = 0
        for y in YEARS:
            zp = download_year_zip(meta["hist"], y)
            n_y = parse_zip_bars(zp, meta["scale"], bars_dict)
            raw_rows += n_y
            print(f"  [parsed] {sym} {y}: {n_y:,} rows", flush=True)
            time.sleep(0.4)

        sorted_items = sorted(bars_dict.items(), key=lambda kv: kv[0])
        del bars_dict
        cleaned, dropped_spikes = filter_spikes(sorted_items)
        del sorted_items

        # Validate strictly ascending timestamps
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
            f"  [DONE] {sym}: bars={bar_count:,} (raw={raw_rows:,}, spikes_dropped={dropped_spikes}), "
            f"range={start_iso}..{end_iso}, price={min_p/scale:.{meta['digits']}f}..{max_p/scale:.{meta['digits']}f}, "
            f"gz={gz_size/1024/1024:.2f} MB",
            flush=True,
        )

        entry = dict(meta)
        entry.pop("hist", None)
        entry.update({
            "file": f"{sym}_M1.bin.gz",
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
        })
        manifest["symbols"][sym] = entry

    manifest["totalCompressedBytes"] = total_bytes
    with open(manifest_path, "w") as f:
        json.dump(manifest, f, indent=2)
    print(f"\nALL DONE. Total compressed data/ size: {total_bytes/1024/1024:.2f} MB", flush=True)


if __name__ == "__main__":
    main()
