#!/usr/bin/env python3
"""Schnittprojekt "Frankfurt-Lacrimosa" (18 s, 25 fps, 1920x1080, H.264/AAC).

Aufruf:  python3 render.py edl.json

Die EDL (edl.json) nennt die Musikdatei, die drei Schnittmarken (in Frames) und
vier austauschbare Einstellungen: water, skyline, facade, ecb.
Jede Einstellung: Quelldatei + Startzeit "in" (Sekunden in der Quelle).
Optional: "stabilize": true (zweistufig mit vid.stab, konstanter Bildausschnitt,
kein Zoom während der Einstellung), "eq": ffmpeg-eq-Filter zur Farbangleichung.

Ausgabe (out/):
  Frankfurt-Lacrimosa.mp4                         Musik + Titel
  Frankfurt-Lacrimosa_ohne-Musik-ohne-Schrift.mp4 gleicher Schnitt, stumm, ohne Titel
  Frankfurt-Lacrimosa_Schnittreserve-EZB-5s.mp4   Fortsetzung der EZB-Totale ab Frame 450
"""
import json, os, subprocess, sys

FPS = 25
TOTAL = 450          # 18,00 s
BLACK = 6            # Schwarz am Anfang (Frames)
FADE_IN = 25         # Auftauchen aus Schwarz (Frames)
TITLE_FADE = 12      # Titel-Einblendung (Frames)
RESERVE = 125        # Schnittreserve 5 s

edl_path = os.path.abspath(sys.argv[1] if len(sys.argv) > 1 else "edl.json")
here = os.path.dirname(edl_path)
edl = json.load(open(edl_path))
P = lambda p: p if os.path.isabs(p) else os.path.join(here, p)
out = P(edl.get("out_dir", "out"))
cache = os.path.join(out, "cache")
os.makedirs(cache, exist_ok=True)

ORDER = ["water", "skyline", "facade", "ecb"]
cuts = edl["cuts"]
bounds = [BLACK] + cuts + [TOTAL]
lens = {k: bounds[i + 1] - bounds[i] for i, k in enumerate(ORDER)}


def run(cmd):
    subprocess.run(cmd, check=True)


def source(k, extra_s=0.0):
    """Liefert (Datei, Startzeit) – bei stabilize vorher stabilisierte Zwischendatei."""
    s = edl["shots"][k]
    src, t_in = P(s["file"]), float(s["in"])
    if not s.get("stabilize"):
        return src, t_in
    pre = 1.0                                   # Vorlauf für die Glättung
    dur = lens[k] / FPS + RESERVE / FPS + 2 * pre
    tag = f"{k}_{os.path.basename(src)}_{t_in:.2f}_{dur:.2f}".replace(" ", "_")
    trf, mp4 = os.path.join(cache, tag + ".trf"), os.path.join(cache, tag + ".mp4")
    start = max(0.0, t_in - pre)
    if not os.path.exists(mp4):
        run(["ffmpeg", "-y", "-v", "error", "-ss", f"{start}", "-t", f"{dur}", "-i", src,
             "-vf", f"vidstabdetect=shakiness=5:accuracy=15:result={trf}", "-f", "null", "-"])
        run(["ffmpeg", "-y", "-v", "error", "-ss", f"{start}", "-t", f"{dur}", "-i", src,
             "-vf", f"vidstabtransform=input={trf}:smoothing={s.get('smoothing', 45)}:optzoom=1:"
                    "zoomspeed=0:interpol=bicubic,unsharp=5:5:0.4",
             "-an", "-c:v", "libx264", "-crf", "12", "-preset", "medium", mp4])
    return mp4, t_in - start


def shot(idx, k, frames, label, offset_frames=0):
    s = edl["shots"][k]
    _, t0 = source(k)
    t0 += offset_frames / FPS
    f = (f"[{idx}:v]trim=start={t0:.4f},setpts=PTS-STARTPTS,fps={FPS},"
         "scale=1920:1080:force_original_aspect_ratio=increase:flags=lanczos,crop=1920:1080,setsar=1")
    if s.get("eq"):
        f += "," + s["eq"]
    f += f",format=yuv420p,trim=end_frame={frames},setpts=PTS-STARTPTS[{label}]"
    return f


def title_filters(inp, outp):
    T = edl["title"]
    t0, d = edl["title_in_frame"] / FPS, TITLE_FADE / FPS
    alpha = f"'min(1,max(0,(t-{t0})/{d}))'"
    col = T.get("color", "0xF3EBDD")
    esc = lambda x: x.replace(":", "\\:").replace("'", "\\'")
    fs, fb = esc(P(T["font_small"])), esc(P(T["font_big"]))
    return [
        # weicher dunkler Verlauf hinter der Schrift (blendet mit dem Titel ein)
        f"color=black:s=1920x1080:r={FPS},format=rgba,"
        f"geq=r=0:g=0:b=0:a='{T.get('shade', 70)}*max(0,1-Y/{T.get('shade_h', 420)})',"
        f"trim=end_frame={TOTAL},fade=t=in:st={t0}:d={d}:alpha=1[shade]",
        f"[{inp}][shade]overlay=0:0:format=auto[sh]",
        f"[sh]drawtext=fontfile='{fs}':text='{T['small']}':fontsize={T['size_small']}:"
        f"fontcolor={col}:x={T['x']}:y={T['y']}:alpha={alpha}:"
        f"shadowcolor=black@0.45:shadowx=0:shadowy=2,"
        f"drawtext=fontfile='{fb}':text='{T['big']}':fontsize={T['size_big']}:"
        f"fontcolor={col}:x={T['x']}:y={T['y']}+{T['gap']}:alpha={alpha}:"
        f"shadowcolor=black@0.45:shadowx=0:shadowy=3[{outp}]",
    ]


def main_cut(with_music, with_text, name):
    inputs, fl = [], []
    for i, k in enumerate(ORDER):
        inputs += ["-i", source(k)[0]]
        fl.append(shot(i, k, lens[k], f"s{i}"))
    fl.append(f"color=black:s=1920x1080:r={FPS},format=yuv420p,trim=end_frame={BLACK},setsar=1[blk]")
    fl.append(f"[s0]fade=t=in:st=0:d={FADE_IN / FPS}[s0f]")
    fl.append("[blk][s0f][s1][s2][s3]concat=n=5:v=1:a=0[vc]")
    last = "vc"
    if with_text:
        fl += title_filters("vc", "vt")
        last = "vt"
    if with_music:
        m = edl["music"]
        inputs += ["-i", P(m["file"])]
        fo = m["fade_out_start"]
        fl.append(f"[4:a]atrim=start={m['offset']}:duration={TOTAL / FPS},asetpts=PTS-STARTPTS,"
                  f"aresample=48000,afade=t=out:st={fo}:d={TOTAL / FPS - fo}:curve=qsin[a]")
    else:
        inputs += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
        fl.append(f"[4:a]atrim=duration={TOTAL / FPS}[a]")
    enc(inputs, ";".join(fl), last, TOTAL, name)


def reserve(name):
    inputs = ["-i", source("ecb")[0], "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
    fl = shot(0, "ecb", RESERVE, "v", offset_frames=lens["ecb"]) + f";[1:a]atrim=duration={RESERVE / FPS}[a]"
    enc(inputs, fl, "v", RESERVE, name)


def enc(inputs, fc, vlabel, frames, name):
    print("render", name, flush=True)
    run(["ffmpeg", "-y", "-v", "error"] + inputs + ["-filter_complex", fc, "-map", f"[{vlabel}]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-r", str(FPS),
         "-profile:v", "high", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2",
         "-frames:v", str(frames), "-movflags", "+faststart", os.path.join(out, name)])


main_cut(True, True, "Frankfurt-Lacrimosa.mp4")
main_cut(False, False, "Frankfurt-Lacrimosa_ohne-Musik-ohne-Schrift.mp4")
reserve("Frankfurt-Lacrimosa_Schnittreserve-EZB-5s.mp4")
