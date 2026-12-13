"""Atualiza o site a partir da pasta CONTEUDO_DO_SITE.

O que estiver nas pastas aparece no site; o que for apagado sai do site.
Fotos e vídeos ganham a marca (c) ALAN AMIZO automaticamente.
Só processa o que é novo ou foi alterado.
"""
import glob, hashlib, json, os, re, shutil, subprocess, sys, unicodedata
from PIL import Image, ImageDraw, ImageFont, ImageOps

BASE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONTEUDO = os.path.join(BASE, "CONTEUDO_DO_SITE")
SITE = os.path.join(BASE, "site")
FONT = "C:/Windows/Fonts/bahnschrift.ttf"
NAME = "ALAN AMIZO"
COPYRIGHT = "(c) Alan Amizo. Todos os direitos reservados. Lei 9.610/98"
FOTO_EXT = (".jpg", ".jpeg", ".png", ".webp")
VIDEO_EXT = (".mp4", ".mov", ".m4v")
CONFIG_PATH = os.path.join(CONTEUDO, "config.json")
DEFAULT_CONFIG = {"whatsapp": "5562993643541", "instagram": "alanamizo.fotografo",
                  "email": "", "cloudflare_projeto": "alanamizo"}


def load_config():
    cfg = dict(DEFAULT_CONFIG)
    if os.path.exists(CONFIG_PATH):
        with open(CONFIG_PATH, encoding="utf-8") as fh:
            cfg.update(json.load(fh))
    return cfg


def save_config(cfg):
    with open(CONFIG_PATH, "w", encoding="utf-8") as fh:
        json.dump(cfg, fh, ensure_ascii=False, indent=1)


def find_with_ext(stem, exts):
    return next((stem + e for e in exts if os.path.exists(stem + e)), None)


def slugify(s):
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def parse_name(stem):
    """'01 Elixir do Amor - Teatro [eventos]' -> ('Elixir do Amor', 'Teatro', ['eventos'])"""
    tags = [slugify(t) for t in re.findall(r"\[(.*?)\]", stem)]
    stem = re.sub(r"\[.*?\]", "", stem)
    stem = re.sub(r"^\s*\d+[\s._-]*", "", stem).strip()
    title, _, kind = stem.partition(" - ")
    return title.strip() or "Sem título", kind.strip(), tags


def is_fresh(out, src):
    return os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(src)


# ---------- fotos ----------
def watermark(im):
    im = im.convert("RGB")
    W, H = im.size
    size = max(14, int(min(W, H) * 0.022))
    font = ImageFont.truetype(FONT, size)
    text = "©  " + "  ".join(NAME)
    layer = Image.new("RGBA", im.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    tw = d.textlength(text, font=font)
    m = int(min(W, H) * 0.035)
    x, y = W - m - tw, H - m - size
    d.text((x + 1, y + 1), text, font=font, fill=(0, 0, 0, 90))
    d.text((x, y), text, font=font, fill=(255, 255, 255, 185))
    return Image.alpha_composite(im.convert("RGBA"), layer).convert("RGB")


def export_photo(src, out, long_edge, q):
    if is_fresh(out, src):
        with Image.open(out) as im:
            return im.size
    with Image.open(src) as raw:  # fecha o arquivo logo (o Windows bloqueia arquivos abertos)
        im = ImageOps.exif_transpose(raw)
        im.load()
    im.thumbnail((long_edge, long_edge), Image.LANCZOS)
    im = watermark(im)
    ex = Image.Exif()
    ex[0x013B] = "Alan Amizo"
    ex[0x8298] = COPYRIGHT
    os.makedirs(os.path.dirname(out), exist_ok=True)
    im.save(out, "JPEG", quality=q, optimize=True, progressive=True, exif=ex)
    return im.size


# ---------- vídeos ----------
def ffmpeg_bin(name):
    found = shutil.which(name)
    if found:
        return found
    hits = glob.glob(os.path.expandvars(r"%LOCALAPPDATA%\Microsoft\WinGet\Packages\*FFmpeg*\*\bin\\" + name + ".exe"))
    return hits[0] if hits else None


def wm_png(width):
    path = os.path.join(os.path.dirname(os.path.abspath(__file__)), f"marca_{width}.png")
    if os.path.exists(path):
        return path
    size = int(width * 0.024)
    font = ImageFont.truetype(FONT, size)
    t = "©  " + "  ".join(NAME)
    tw = int(ImageDraw.Draw(Image.new("RGBA", (1, 1))).textlength(t, font=font))
    im = Image.new("RGBA", (tw + 4, size + 8), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.text((2, 2), t, font=font, fill=(0, 0, 0, 90))
    d.text((0, 0), t, font=font, fill=(255, 255, 255, 185))
    os.makedirs(os.path.dirname(path), exist_ok=True)
    im.save(path)
    return path


def media_id(prefix, path):
    """Identificador estável: não muda quando o arquivo só é renumerado/reordenado."""
    stem = re.sub(r"\[.*?\]", "", os.path.splitext(os.path.basename(path))[0])
    stem = re.sub(r"^\s*\d+[\s._-]*", "", stem)
    st = os.stat(path)
    tag = hashlib.md5(f"{st.st_size}-{int(st.st_mtime)}".encode()).hexdigest()[:6]
    return f"alan-amizo_{prefix}_{slugify(stem)}-{tag}"


def export_video(src, out, ffmpeg, ffprobe):
    poster = out[:-4] + ".jpg"
    dur = float(subprocess.run([ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", src],
                               capture_output=True, text=True, check=True).stdout.strip() or 1)
    if not is_fresh(out, src):
        print(f"   codificando vídeo (pode levar alguns minutos)...")
        # o Cloudflare aceita no máximo 25 MB por arquivo: limita o bitrate pela duração
        kbps = int(min(2000, 22 * 8 * 1024 / dur - 128))
        if kbps < 300:
            print(f"   AVISO: vídeo longo ({dur/60:.0f} min). Para o site, prefira cortes de até ~3 min.")
            kbps = 300
        sc = "scale='if(gt(iw,ih),-2,720)':'if(gt(iw,ih),720,-2)'"
        subprocess.run([ffmpeg, "-v", "error", "-y", "-i", src, "-i", wm_png(720),
                        "-filter_complex", f"[0:v]{sc}[v];[v][1:v]overlay=W-w-W*0.04:H-h-H*0.03",
                        "-c:v", "libx264", "-preset", "slow", "-crf", "26", "-maxrate", f"{kbps}k", "-bufsize", f"{kbps*2}k",
                        "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart",
                        "-metadata", "artist=Alan Amizo", "-metadata", f"copyright={COPYRIGHT}", out], check=True)
    # capa: imagem com o mesmo nome do vídeo, se existir; senão um quadro do vídeo
    custom = next((os.path.splitext(src)[0] + e for e in FOTO_EXT if os.path.exists(os.path.splitext(src)[0] + e)), None)
    if custom:
        export_photo(custom, poster, 1280, 80)
    elif not is_fresh(poster, out):
        seek = f"{min(3.0, dur * 0.4):.2f}"
        subprocess.run([ffmpeg, "-v", "error", "-y", "-ss", seek, "-i", out, "-frames:v", "1", "-q:v", "4", poster], check=True)
    w, h = subprocess.run([ffprobe, "-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height",
                           "-of", "csv=p=0", out], capture_output=True, text=True, check=True).stdout.strip().split(",")[:2]
    return int(w), int(h)


def numbered_dirs(path):
    """Subpastas em ordem; '2 Eventos' -> ('eventos', 'Eventos')."""
    out = []
    for d in sorted(os.listdir(path)):
        full = os.path.join(path, d)
        if os.path.isdir(full) and not d.startswith(("_", ".")):
            label = re.sub(r"^\s*\d+[\s._-]*", "", d).strip()
            out.append((slugify(label), label, full))
    return out


def files(path, exts):
    return sorted(f for f in os.listdir(path) if f.lower().endswith(exts) and not f.startswith("."))


def main():
    produced = set()
    categories, photos, videos = [], [], []

    print("\n== FOTOS ==")
    for slug, label, folder in numbered_dirs(os.path.join(CONTEUDO, "fotos")):
        items = files(folder, FOTO_EXT)
        if not items:
            continue
        categories.append({"slug": slug, "label": label})
        print(f" {label}: {len(items)} foto(s)")
        for f in items:
            stem = os.path.splitext(f)[0]
            title, kind, tags = parse_name(stem)
            src = os.path.join(folder, f)
            pid = media_id(slug, src)
            w, h = export_photo(src, os.path.join(SITE, "img", "full", pid + ".jpg"), 2000, 82)
            export_photo(src, os.path.join(SITE, "img", "thumb", pid + ".jpg"), 900, 78)
            produced.update({os.path.join("img", "full", pid + ".jpg"), os.path.join("img", "thumb", pid + ".jpg")})
            photos.append({"id": pid, "serie": slug, "tags": [t for t in tags if t != slug],
                           "title": title, "kind": kind, "w": w, "h": h})

    # tags que não são pastas viram filtros extras (ex.: [eventos])
    known = {c["slug"] for c in categories}
    for p in photos:
        for t in p["tags"]:
            if t not in known:
                categories.append({"slug": t, "label": t.capitalize()})
                known.add(t)

    print("\n== DESTAQUES ==")
    destaques = os.path.join(CONTEUDO, "destaques")
    for name, edge in (("capa", 2000), ("sobre", 1100)):
        src = find_with_ext(os.path.join(destaques, name), FOTO_EXT)
        if src:
            export_photo(src, os.path.join(SITE, "img", name + ".jpg"), edge, 84)
            print(f" {name}: ok")
        else:
            print(f" {name}: (sem arquivo, mantendo o atual)")

    ffmpeg, ffprobe = ffmpeg_bin("ffmpeg"), ffmpeg_bin("ffprobe")
    vdir = os.path.join(CONTEUDO, "videos")
    vitems = files(vdir, VIDEO_EXT)
    intro = find_with_ext(os.path.join(destaques, "apresentacao"), VIDEO_EXT)
    if (vitems or intro) and (not ffmpeg or not ffprobe):
        sys.exit("ERRO: ffmpeg não encontrado. Instale com:  winget install Gyan.FFmpeg")

    failures = []  # um vídeo com problema não impede os outros
    intro_out = os.path.join(SITE, "video", "apresentacao.mp4")
    if intro:
        print(" vídeo de apresentação")
        try:
            export_video(intro, intro_out, ffmpeg, ffprobe)
        except subprocess.CalledProcessError:
            failures.append("vídeo de apresentação")
            intro = None
    if not intro:
        for f in (intro_out, intro_out[:-4] + ".jpg"):
            if os.path.exists(f):
                os.remove(f)

    print("\n== VÍDEOS ==")
    for f in vitems:
        title, kind, _ = parse_name(os.path.splitext(f)[0])
        src = os.path.join(vdir, f)
        vid = media_id("filme", src)
        print(f" {title}")
        try:
            w, h = export_video(src, os.path.join(SITE, "video", vid + ".mp4"), ffmpeg, ffprobe)
        except subprocess.CalledProcessError:
            print(f"   ERRO: não foi possível processar '{f}'")
            failures.append(f)
            continue
        produced.update({os.path.join("video", vid + ".mp4"), os.path.join("video", vid + ".jpg")})
        videos.append({"id": vid, "title": title, "kind": kind, "w": w, "h": h})

    # remove do site o que foi apagado das pastas
    removed = 0
    for sub in (os.path.join("img", "full"), os.path.join("img", "thumb"), "video"):
        for f in glob.glob(os.path.join(SITE, sub, "alan-amizo_*")):
            if os.path.relpath(f, SITE) not in produced:
                os.remove(f)
                removed += 1

    cfg = load_config()
    site_cfg = {
        "contact": {k: cfg.get(k, "") for k in ("whatsapp", "instagram", "email")},
        "heroVideo": "video/apresentacao.mp4" if intro else "",
    }
    with open(os.path.join(SITE, "js", "data.js"), "w", encoding="utf-8") as fh:
        fh.write("// GERADO AUTOMATICAMENTE por ferramentas/atualizar_site.py — não edite à mão.\n")
        fh.write("window.SITE = " + json.dumps(site_cfg, ensure_ascii=False) + ";\n")
        fh.write("window.CATEGORIES = " + json.dumps(categories, ensure_ascii=False) + ";\n")
        fh.write("window.PHOTOS = " + json.dumps(photos, ensure_ascii=False, indent=1) + ";\n")
        fh.write("window.VIDEOS = " + json.dumps(videos, ensure_ascii=False, indent=1) + ";\n")

    print(f"\nPronto: {len(photos)} fotos, {len(videos)} vídeos, {removed} arquivo(s) antigo(s) removido(s).")
    if failures:
        sys.exit("Não foi possível processar: " + ", ".join(failures) + ". Tente exportar de novo em MP4.")


if __name__ == "__main__":
    main()
