#!/usr/bin/env python3
"""从 UptimeRobot 抓取监控状态，生成 data/status.json。

环境变量：UPTIMEROBOT_API_KEY（只读 key 即可）
输出：data/status.json
"""
import json
import os
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone

API = "https://api.uptimerobot.com/v2/getMonitors"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "data", "status.json")


def fetch(key):
    body = urllib.parse.urlencode({
        "api_key": key,
        "format": "json",
        "logs": "0",
        "response_times": "1",
        "response_times_limit": "1",
        "custom_uptime_ratios": "1-7-30",
    }).encode()
    req = urllib.request.Request(
        API, data=body,
        headers={"Content-Type": "application/x-www-form-urlencoded", "User-Agent": "status-page"},
    )
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.load(r)
    if data.get("stat") != "ok":
        raise SystemExit("UptimeRobot 返回错误: %s" % (data.get("error") or data))
    return data.get("monitors", [])


def num(v):
    try:
        return round(float(v), 2)
    except (TypeError, ValueError):
        return None


def build(monitors):
    out = []
    for m in monitors:
        ratios = (m.get("custom_uptime_ratio") or "").split("-")
        r1 = num(ratios[0]) if len(ratios) > 0 else None
        r7 = num(ratios[1]) if len(ratios) > 1 else None
        r30 = num(ratios[2]) if len(ratios) > 2 else None

        resp = None
        rt = m.get("response_times") or []
        if rt:
            resp = num(rt[-1].get("value"))
        if resp is None:
            resp = num(m.get("average_response_time"))

        out.append({
            "id": m.get("id"),
            "name": m.get("friendly_name") or "",
            "url": m.get("url") or "",
            "status": m.get("status"),
            "interval": m.get("interval"),
            "response_ms": resp,
            "uptime": {"d1": r1, "d7": r7, "d30": r30},
        })

    out.sort(key=lambda x: x["name"].lower())
    return {
        "updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "total": len(out),
        "monitors": out,
    }


def main():
    key = os.environ.get("UPTIMEROBOT_API_KEY", "").strip()
    if not key:
        print("缺少环境变量 UPTIMEROBOT_API_KEY", file=sys.stderr)
        return 1
    data = build(fetch(key))
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(data, fh, ensure_ascii=False, indent=2)
        fh.write("\n")
    print("已写入 %s：%d 个监控" % (OUT, data["total"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
