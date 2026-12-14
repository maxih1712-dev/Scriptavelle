#!/bin/bash
# Lädt die verwendeten Commons-Clips (1080p-Transcodes) nach clips/.
# Bei HTTP 429 (Rate-Limit von Wikimedia) einfach später erneut ausführen.
set -e
cd "$(dirname "$0")"; mkdir -p clips
get() { # $1 = Commons-Dateiname, $2 = Ziel
  [ -s "clips/$2" ] && { echo "vorhanden: $2"; return; }
  f="${1// /_}"; h=$(printf '%s' "$f" | md5sum | cut -c1-32)
  q=$(python3 -c "import urllib.parse,sys;print(urllib.parse.quote(sys.argv[1]))" "$f")
  curl -fsSL -A "EduVideoCutter/1.0 (school project)" -o "clips/$2" \
    "https://upload.wikimedia.org/wikipedia/commons/transcoded/${h:0:1}/${h:0:2}/$q/$q.1080p.vp9.webm" && echo "ok: $2"
}
get "Mainkai, Frankfurt 135518.webm"    Mainkai_Frankfurt_135518.1080p.webm
get "Main Tower, Frankfurt 125859.webm" Main_Tower_Frankfurt_125859.1080p.webm
get "Main Tower, Frankfurt 125745.webm" Main_Tower_Frankfurt_125745.1080p.webm
# Offizielle Luftaufnahme der EZB (Seite "Footage for TV stations", ecb.europa.eu)
[ -s clips/ECB_Main_Building_Aerial_Footage_2017.mp4 ] || curl -fsSL -o clips/ECB_Main_Building_Aerial_Footage_2017.mp4 \
  "https://www.dropbox.com/s/ze4889g5942gpvg/20170822_ECB%20Main%20Building%20Aerial%20Footage.mp4?dl=1" && echo "ok: ECB"
