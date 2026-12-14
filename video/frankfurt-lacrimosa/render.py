#!/usr/bin/env python3
"""Schnittprojekt "Frankfurt-Lacrimosa" (18 s, 25 fps, 1920x1080).

Aufruf:  python3 render.py edl.json
Die EDL (edl.json) nennt Musikdatei und vier austauschbare Clips.
Alle Schnittmarken sind in Frames (25 fps) angegeben und aus der Musik abgeleitet.
"""
import json, subprocess, sys, os

FPS = 25
TOTAL = 450                     # 18,00 s
BLACK = 6                       # schwarze Frames am Anfang
FADE_IN = 25                    # Auftauchen aus Schwarz (1 s)
TITLE_FADE = 12                 # Titel-Einblendung
RESERVE = 5 * FPS               # Schnittreserve der EZB-Totale

edl = json.load(open(sys.argv[1]))
here = os.path.dirname(os.path.abspath(sys.argv[1]))
P = lambda p: p if os.path.isabs(p) else os.path.join(here, p)
out = P(edl.get("out_dir", "out"))
os.makedirs(out, exist_ok=True)

m = edl["music"]
cut = edl["cuts"]               # Frames: Wasser->Skyline, Skyline->Fassade, Fassade->EZB (Choreinsatz)
shots = edl["shots"]            # water, skyline, facade, ecb
bounds = [BLACK, cut[0], cut[1], cut[2], TOTAL]
title_in = edl.get("title_in_frame", 390)

def shot_filter(i, s, frames, label):
    # Ausschnitt [in, in+frames) aus Quelle, auf 1920x1080 skaliert/beschnitten, 25 fps, optional ruhiger Schwenk via crop
    w = s.get("crop_w"); x0 = s.get("pan_x0", 0.5); x1 = s.get("pan_x1", x0)
    f = (f"[{i}:v]trim=start={s['in']}:duration={frames/FPS+1},setpts=PTS-STARTPTS,fps={FPS},"
         f"scale=-2:{s.get('scale_h',1080)}:flags=lanczos,")
    if s.get("hflip"): f += "hflip,"
    # Bewegung: crop-Fenster wandert linear von x0 nach x1 (Anteile der freien Breite)
    f += (f"crop=1920:1080:x='(iw-1920)*({x0}+({x1}-{x0})*min(1,n/{frames}))':y='(ih-1080)*{s.get('y',0.5)}',"
          f"setsar=1,format=yuv420p,trim=end_frame={frames},setpts=PTS-STARTPTS")
    if s.get("eq"): f += "," + s["eq"]
    return f + f"[{label}]"

def build(with_music, with_text, reserve=False):
    inputs, parts = [], []
    for k in ["water", "skyline", "facade", "ecb"]:
        inputs += ["-i", P(shots[k]["file"])]
    lens = [bounds[i+1]-bounds[i] for i in range(4)]
    if reserve:
        # nur die EZB-Totale: direkt im Anschluss an Frame 450 weiter, ohne Schrift, ohne Musik
        s = dict(shots["ecb"]); s["in"] = s["in"] + lens[3]/FPS
        f = shot_filter(3, s, RESERVE, "v")
        cmd = ["ffmpeg", "-y", "-v", "error"] + inputs + ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo",
               "-filter_complex", f, "-map", "[v]", "-map", "4:a", "-t", str(RESERVE/FPS)]
        return cmd
    fl = []
    for i, k in enumerate(["water", "skyline", "facade", "ecb"]):
        fl.append(shot_filter(i, shots[k], lens[i], f"s{i}"))
    fl.append(f"color=black:s=1920x1080:r={FPS},format=yuv420p,trim=end_frame={BLACK}[blk]")
    fl.append(f"[s0]fade=t=in:st=0:d={FADE_IN/FPS}[s0f]")
    fl.append("[blk][s0f][s1][s2][s3]concat=n=5:v=1:a=0[vc]")
    last = "vc"
    if with_text:
        T = edl["title"]; t0 = title_in/FPS; d = TITLE_FADE/FPS
        a = f"alpha='min(1,max(0,(t-{t0})/{d}))'"
        col = T.get("color", "0xF3EBDD")
        fl.append(f"[vc]drawtext=fontfile='{P(T['font_small'])}':text='{T['small']}':fontsize={T.get('size_small',30)}:"
                  f"fontcolor={col}:x={T['x']}:y={T['y']}:{a}:shadowcolor=black@0.35:shadowx=0:shadowy=2,"
                  f"drawtext=fontfile='{P(T['font_big'])}':text='{T['big']}':fontsize={T.get('size_big',84)}:"
                  f"fontcolor={col}:x={T['x']}:y={T['y']}+{T.get('gap',52)}:{a}:shadowcolor=black@0.35:shadowx=0:shadowy=3[vt]")
        last = "vt"
    cmd = ["ffmpeg", "-y", "-v", "error"] + inputs
    if with_music:
        cmd += ["-i", P(m["file"])]
        fo = m.get("fade_out_start", 16.0)
        fl.append(f"[4:a]atrim=start={m['offset']}:duration={TOTAL/FPS},asetpts=PTS-STARTPTS,"
                  f"aresample=48000,afade=t=out:st={fo}:d={TOTAL/FPS-fo}:curve=qsin[a]")
    else:
        cmd += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
        fl.append(f"[4:a]atrim=duration={TOTAL/FPS}[a]")
    cmd += ["-filter_complex", ";".join(fl), "-map", f"[{last}]", "-map", "[a]"]
    return cmd

enc = ["-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-r", str(FPS),
       "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2", "-movflags", "+faststart"]
jobs = [("Frankfurt-Lacrimosa.mp4", build(True, True)),
        ("Frankfurt-Lacrimosa_ohne-Musik-ohne-Schrift.mp4", build(False, False)),
        ("Frankfurt-Lacrimosa_Schnittreserve-EZB-5s.mp4", build(False, False, reserve=True))]
for name, cmd in jobs:
    full = cmd + enc + ["-frames:v", str(RESERVE if "Reserve" in name else TOTAL), os.path.join(out, name)]
    print("render", name); subprocess.run(full, check=True)
