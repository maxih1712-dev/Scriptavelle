#!/usr/bin/env python3
"""Frankfurt-Lacrimosa, Fassung 2 (cinematisch).

Aufruf:  python3 render.py [edl.json]

Alles, was den Schnitt bestimmt, steht in edl.json:
  fps, total_frames, music (Datei, Startversatz, Ausblende), shots (Quelle, In-Punkt,
  Länge in Frames, optionaler fester Bildausschnitt, Belichtung), grade, title.
Die Typografie wird mit Pillow Frame für Frame gerendert (Buchstabenabstand, Linie,
Einblendung) und mit ffmpeg über das Bild gelegt.

Ausgabe (out/):
  Frankfurt-Lacrimosa.mp4                          Musik + Titel
  Frankfurt-Lacrimosa_ohne-Musik-ohne-Schrift.mp4  gleicher Schnitt und Look, stumm, ohne Titel
  Frankfurt-Lacrimosa_Schnittreserve-EZB-5s.mp4    Fortsetzung der letzten Einstellung (graded, ohne Titel)
"""
import json, os, shutil, subprocess, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

edl_path = os.path.abspath(next((a for a in sys.argv[1:] if not a.startswith("--")), "edl.json"))
here = os.path.dirname(edl_path)
E = json.load(open(edl_path))
P = lambda p: p if os.path.isabs(p) else os.path.join(here, p)
FPS, TOTAL = E["fps"], E["total_frames"]
W, H = 1920, 1080
out = P(E.get("out_dir", "out"))
os.makedirs(out, exist_ok=True)
if "--fresh" in sys.argv:
    shutil.rmtree(os.path.join(out, "cache"), ignore_errors=True)


def run(cmd):
    subprocess.run(cmd, check=True)


# ---------------------------------------------------------------- Bild
def shot_chain(idx, s, frames, label, extra_in=0.0):
    """Filterkette für eine Einstellung; Eingang ist bereits per -ss auf den In-Punkt gesetzt."""
    f = f"[{idx}:v]fps={FPS}"
    if "crop" in s:                       # fester Ausschnitt in Quellpixeln (kein Zoom-Effekt)
        x, y, w, h = s["crop"]
        f += f",crop={w}:{h}:{x}:{y}"
    if E.get("logo_crop") and s.get("has_logo"):
        f += ",crop=iw/1.12:ih/1.12:0:ih-ih/1.12"   # unten links verankert, Logo oben rechts fällt raus
    f += f",scale={W}:{H}:force_original_aspect_ratio=increase:flags=lanczos,crop={W}:{H},setsar=1"
    ex = s.get("exposure", {})
    if ex:
        f += (f",eq=brightness={ex.get('brightness', 0)}:gamma={ex.get('gamma', 1)}"
              f":saturation={ex.get('saturation', 1)}:contrast={ex.get('contrast', 1)}")
    if s.get("fade_in_frames"):
        f += f",fade=t=in:st=0:d={s['fade_in_frames'] / FPS}"
    f += f",format=yuv420p,trim=end_frame={frames},setpts=PTS-STARTPTS[{label}]"
    return f


def prerender(k, s, frames, extra_in=0.0, tag=""):
    """Rendert eine Einstellung einzeln (verlustarm) nach out/cache, gibt den Pfad zurück."""
    os.makedirs(os.path.join(out, "cache"), exist_ok=True)
    dst = os.path.join(out, "cache", f"shot{k}{tag}.mp4")
    t0 = s["in"] + extra_in
    run(["ffmpeg", "-y", "-v", "error", "-ss", f"{t0:.4f}", "-i", P(s["file"]), "-filter_complex",
         shot_chain(0, s, frames, "v"), "-map", "[v]", "-an", "-c:v", "libx264", "-preset", "fast",
         "-crf", "8", "-frames:v", str(frames), dst])
    return dst


def grade_chain(inp, outp):
    g = E["grade"]
    return (f"[{inp}]format=gbrp,"
            f"curves=master='{g['curve']}',"
            f"colorbalance=rs={g['shadows'][0]}:gs={g['shadows'][1]}:bs={g['shadows'][2]}:"
            f"rm={g['mids'][0]}:gm={g['mids'][1]}:bm={g['mids'][2]}:"
            f"rh={g['highs'][0]}:gh={g['highs'][1]}:bh={g['highs'][2]},"
            f"eq=saturation={g['saturation']}:contrast={g['contrast']},"
            f"vignette=angle={g['vignette']},format=yuv420p[{outp}]")


def grain(inp, outp):
    return f"[{inp}]noise=c0s={E['grade']['grain']}:c0f=t+u[{outp}]"


# ---------------------------------------------------------------- Titel
def render_title(dirpath):
    T = E["title"]
    shutil.rmtree(dirpath, ignore_errors=True); os.makedirs(dirpath)
    n = TOTAL - T["start_frame"]
    f_small = ImageFont.truetype(P(T["font_small"]), T["size_small"])
    f_big = ImageFont.truetype(P(T["font_big"]), T["size_big"])

    def spaced(draw, x, y, text, font, track_px, fill):
        for ch in text:
            draw.text((x, y), ch, font=font, fill=fill)
            x += draw.textlength(ch, font=font) + track_px
        return x - track_px

    def width(text, font, track_px):
        d = ImageDraw.Draw(Image.new("L", (1, 1)))
        return sum(d.textlength(c, font=font) for c in text) + track_px * (len(text) - 1)

    ease = lambda u: 1 - (1 - max(0, min(1, u))) ** 3
    # weicher dunkler Schleier hinter dem Titelblock (einmal berechnet, mit dem Titel eingeblendet)
    veil = Image.new("L", (W, H), 0)
    vx, vy, vw, vh = T.get("veil", [0, 0, 0, 0])
    if vw:
        ImageDraw.Draw(veil).ellipse([vx, vy, vx + vw, vy + vh], fill=T.get("veil_alpha", 120))
        veil = veil.filter(ImageFilter.GaussianBlur(T.get("veil_blur", 90)))
    for i in range(n):
        t = i / FPS
        a = ease(t / T["fade_s"])                       # Einblendung
        drift = T["drift_px"] * (1 - ease(t / T["settle_s"]))   # sanftes Aufsteigen
        p = min(1, t / T["track_s"])                     # langsam wachsender Buchstabenabstand
        tr_s = T["size_small"] * (T["track_small"][0] + (T["track_small"][1] - T["track_small"][0]) * p)
        tr_b = T["size_big"] * (T["track_big"][0] + (T["track_big"][1] - T["track_big"][0]) * p)
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        if vw:
            img.putalpha(veil.point(lambda v: int(v * a)))
        d = ImageDraw.Draw(img)
        x, y = T["x"], T["y"] + drift
        ivory, gold = tuple(T["color"]), tuple(T["gold"])
        lines = T["big"].split("\n")
        wb = max(width(l, f_big, tr_b) for l in lines)
        if T.get("align") == "center":
            x = (W - wb) / 2
        spaced(d, x + (wb - width(T["small"], f_small, tr_s)) / 2 if T.get("align") == "center" else x,
               y, T["small"], f_small, tr_s, gold + (int(255 * a),))
        ly = y + T["size_small"] + T["gap"] * 0.45
        lw = wb * ease((t - 0.15) / T["line_s"])          # feine Goldlinie wächst
        lx = x + (wb - lw) / 2 if T.get("align") == "center" else x
        if lw > 1:
            d.line([(lx, ly), (lx + lw, ly)], fill=gold + (int(170 * a),), width=1)
        for j, l in enumerate(lines):
            spaced(d, x, y + T["size_small"] + T["gap"] + j * T["size_big"] * T.get("leading", 1.15),
                   l, f_big, tr_b, ivory + (int(255 * a),))
        img.save(os.path.join(dirpath, f"{i:04d}.png"))
    return n


# ---------------------------------------------------------------- Zusammenbau
def build(with_music, with_text, name):
    shots = E["shots"]
    assert E["black_frames"] + sum(s["frames"] for s in shots) == TOTAL, "Summe der Frames stimmt nicht"
    lst = os.path.join(out, "cache", "concat.txt")
    if not os.path.exists(lst):
        files = []
        blk = os.path.join(out, "cache", "black.mp4")
        os.makedirs(os.path.dirname(blk), exist_ok=True)
        run(["ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", f"color=black:s={W}x{H}:r={FPS}",
             "-frames:v", str(E["black_frames"]), "-c:v", "libx264", "-crf", "8", "-pix_fmt", "yuv420p", blk])
        files.append(blk)
        for k, s in enumerate(shots):
            print("  shot", k + 1, s.get("name", ""), flush=True)
            files.append(prerender(k, s, s["frames"]))
        open(lst, "w").write("".join(f"file '{f}'\n" for f in files))
    inputs = ["-f", "concat", "-safe", "0", "-i", lst]
    fl = [f"[0:v]fps={FPS},setpts=N/({FPS}*TB)[cut]", grade_chain("cut", "graded")]
    last, nin = "graded", 1
    if with_text:
        render_title(os.path.join(out, "title_frames"))
        inputs += ["-framerate", str(FPS), "-i", os.path.join(out, "title_frames", "%04d.png")]
        st = E["title"]["start_frame"] / FPS
        fl.append(f"[{nin}:v]format=rgba,setpts=PTS+{st}/TB[tt]")
        fl.append("[graded][tt]overlay=0:0:eof_action=pass:format=auto[titled]")
        last = "titled"; nin += 1
    fl.append(grain(last, "v"))
    m = E["music"]
    dur = TOTAL / FPS
    if with_music:
        inputs += ["-i", P(m["file"])]
        fl.append(f"[{nin}:a]atrim=start={m['offset']}:duration={dur},asetpts=PTS-STARTPTS,aresample=48000,"
                  f"volume={m.get('gain_db', 0)}dB,"
                  f"afade=t=out:st={m['fade_out_start']}:d={dur - m['fade_out_start']:.3f}:curve=qsin[a]")
    else:
        inputs += ["-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"]
        fl.append(f"[{nin}:a]atrim=duration={dur}[a]")
    encode(inputs, ";".join(fl), TOTAL, name)


def build_reserve(name, frames=125):
    s = E["shots"][-1]
    src = prerender(len(E["shots"]) - 1, s, frames, extra_in=s["frames"] / FPS, tag="_reserve")
    fl = ["[0:v]null[r]", grade_chain("r", "g"), grain("g", "v"), f"[1:a]atrim=duration={frames / FPS}[a]"]
    encode(["-i", src, "-f", "lavfi", "-i", "anullsrc=r=48000:cl=stereo"], ";".join(fl), frames, name)


def encode(inputs, fc, frames, name):
    print("render", name, flush=True)
    run(["ffmpeg", "-y", "-v", "error"] + inputs + ["-filter_complex", fc, "-map", "[v]", "-map", "[a]",
         "-c:v", "libx264", "-preset", "slow", "-crf", "15", "-tune", "grain", "-pix_fmt", "yuv420p",
         "-r", str(FPS), "-profile:v", "high", "-c:a", "aac", "-b:a", "256k", "-ar", "48000", "-ac", "2",
         "-frames:v", str(frames), "-movflags", "+faststart", os.path.join(out, name)])


args = [a for a in sys.argv[1:] if not a.startswith("--")]
only = args[1] if len(args) > 1 else "all"
if only in ("all", "main"):
    build(True, True, "Frankfurt-Lacrimosa.mp4")
if only in ("all", "clean"):
    build(False, False, "Frankfurt-Lacrimosa_ohne-Musik-ohne-Schrift.mp4")
if only in ("all", "reserve"):
    build_reserve("Frankfurt-Lacrimosa_Schnittreserve-EZB-5s.mp4")
