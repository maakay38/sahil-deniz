"""Sync the AtcekBalikTV catalogue; no API key is required for incremental RSS sync."""
import datetime as dt
import json
import os
import re
import urllib.parse
import urllib.request
import xml.etree.ElementTree as ET
from pathlib import Path

CHANNEL = "UCH7VCWwkt4j8U9S7-0HX5eg"
UPLOADS = "UUH7VCWwkt4j8U9S7-0HX5eg"
FILE = Path(__file__).resolve().parents[1] / "tv-videos.json"
NS = {"a": "http://www.w3.org/2005/Atom", "yt": "http://www.youtube.com/xml/schemas/2015", "media": "http://search.yahoo.com/mrss/"}
ID = re.compile(r"^[A-Za-z0-9_-]{11}$")

def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "Sahil-Deniz AV TV/1.0"})
    with urllib.request.urlopen(req, timeout=25) as response:
        return response.read()

def category(title):
    t = title.replace("İ", "i").lower()
    for pattern, label in [
        (r"turna|tatlı su|tatli su|perch|kasna|kızılkanat", "Tatlı su"),
        (r"spin|palamut|shore jig", "Spin / Jig"),
        (r"testi|titanyum|kamış|setle|teknikleri", "Ekipman / Teknik"),
        (r"lrf|istavrit|istarvit|chiku|silikon|çinekop", "LRF"),
    ]:
        if re.search(pattern, t):
            return label
    return "Diğer"

def view_data(value, previous=None):
    """Preserve the last observed count and date if unavailable."""
    old = previous[4:7] if previous and len(previous) >= 7 else [None, "", False]
    if value is None or not str(value).isdigit():
        return old
    count = int(value)
    if old[0] == count and not old[2]:
        return old
    return [count, dt.datetime.now(dt.timezone.utc).isoformat(), False]

def rss(old):
    root = ET.fromstring(get("https://www.youtube.com/feeds/videos.xml?channel_id=" + CHANNEL))
    previous = {v[0]: v for v in old}
    new = []
    for entry in sorted(root.findall("a:entry", NS), key=lambda e: e.findtext("a:published", "", NS), reverse=True):
        ident = entry.findtext("yt:videoId", "", NS)
        title = entry.findtext("a:title", "", NS)
        if ID.fullmatch(ident) and title:
            prior = previous.get(ident)
            stats = entry.find("media:group/media:community/media:statistics", NS)
            views = stats.get("views") if stats is not None else None
            new.append([ident, title, prior[2] if prior else "", category(title)] + view_data(views, prior))
    if not new:
        raise RuntimeError("Feed returned no valid video entries; keeping previous catalogue")
    seen = {v[0] for v in new}
    return new + [v for v in old if v[0] not in seen]

def api(key, resource, **params):
    params["key"] = key
    url = "https://www.googleapis.com/youtube/v3/" + resource + "?" + urllib.parse.urlencode(params)
    try:
        return json.loads(get(url))
    except Exception:
        # Never print a URL that contains the API key.
        raise RuntimeError("YouTube API request failed; verify the secret and quota") from None

def duration(value):
    m = re.fullmatch(r"P(?:(\d+)D)?T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?", value or "")
    if not m:
        return ""
    d, h, minute, sec = [int(n or 0) for n in m.groups()]
    h += d * 24
    return f"{h}:{minute:02d}:{sec:02d}" if h else f"{minute}:{sec:02d}"

def full_sync(key, old):
    previous = {v[0]: v for v in old}
    ids = []
    token = None
    while True:
        params = dict(part="contentDetails", playlistId=UPLOADS, maxResults=50)
        if token:
            params["pageToken"] = token
        data = api(key, "playlistItems", **params)
        for item in data.get("items", []):
            ident = item["contentDetails"]["videoId"]
            if ID.fullmatch(ident) and ident not in ids:
                ids.append(ident)
        token = data.get("nextPageToken")
        if not token:
            break
    found = {}
    for start in range(0, len(ids), 50):
        data = api(key, "videos", part="snippet,contentDetails,status,statistics", id=",".join(ids[start:start+50]))
        for item in data.get("items", []):
            if item["status"]["privacyStatus"] != "public" or item["snippet"]["channelId"] != CHANNEL:
                continue
            title = item["snippet"]["title"]
            found[item["id"]] = [item["id"], title, duration(item["contentDetails"].get("duration")), category(title)] + view_data(item.get("statistics", {}).get("viewCount"), previous.get(item["id"]))
    if not found:
        raise RuntimeError("No public video entries were returned; preserving catalogue")
    return [found[i] for i in ids if i in found]

def main():
    old = json.loads(FILE.read_text(encoding="utf-8"))
    key = os.getenv("YOUTUBE_API_KEY", "").strip()
    mode = "api" if key else "rss"
    videos = full_sync(key, old["videos"]) if key else rss(old["videos"])
    assert len({v[0] for v in videos}) == len(videos)
    if videos == old["videos"] and mode == old.get("mode"):
        print(f"No changes: {len(videos)} videos")
        return
    data = {"channelId": CHANNEL, "updatedAt": dt.datetime.now(dt.timezone.utc).isoformat(), "mode": mode, "videos": videos}
    FILE.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(f"Updated: {len(videos)} videos ({mode})")

if __name__ == "__main__":
    main()
