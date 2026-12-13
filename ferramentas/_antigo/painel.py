"""Painel do site — servidor local (só neste computador) para gerenciar fotos, vídeos e publicar.

Abra pelo atalho "PAINEL DO SITE.bat". Endereço: http://127.0.0.1:8765/painel
"""
import contextlib, hashlib, io, json, os, re, subprocess, sys, threading, time, traceback, webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlparse

from PIL import Image, ImageOps

import atualizar_site as tool

HERE = os.path.dirname(os.path.abspath(__file__))
CONTEUDO, SITE = tool.CONTEUDO, tool.SITE
FOTOS = os.path.join(CONTEUDO, "fotos")
VIDEOS = os.path.join(CONTEUDO, "videos")
DESTAQUES = os.path.join(CONTEUDO, "destaques")
LIXEIRA = os.path.join(CONTEUDO, "_lixeira")
CACHE = os.path.join(HERE, ".cache")
UI = os.path.join(HERE, "painel")
NODE = os.path.join(HERE, "node", "node.exe")
WRANGLER = os.path.join(HERE, "cloudflare", "node_modules", "wrangler", "bin", "wrangler.js")
PORT = 8765

# ---------------------------------------------------------------- estado / tarefas em segundo plano
STATE = {"busy": None, "dirty": False, "log": [], "error": "", "cloudflare": {"checked": False, "account": ""}}
LOCK = threading.Lock()


def log(line):
    STATE["log"] = (STATE["log"] + [line])[-300:]


class _LogWriter(io.TextIOBase):
    def write(self, s):
        for line in s.splitlines():
            if line.strip():
                log(line)
        return len(s)


def run_build():
    """Roda o atualizar_site enquanto houver alterações pendentes."""
    with LOCK:
        while STATE["dirty"]:
            STATE["dirty"] = False
            STATE["busy"] = "processando"
            STATE["error"] = ""
            try:
                with contextlib.redirect_stdout(_LogWriter()):
                    tool.main()
            except SystemExit as e:
                STATE["error"] = str(e)
            except Exception as e:  # noqa: BLE001 — mostra qualquer falha no painel
                STATE["error"] = f"Erro ao processar: {e}"
                log(traceback.format_exc())
        STATE["busy"] = None


def request_build():
    STATE["dirty"] = True
    threading.Thread(target=run_build, daemon=True).start()


def wrangler(*args, timeout=900):
    env = dict(os.environ, PATH=os.path.dirname(NODE) + os.pathsep + os.environ.get("PATH", ""),
               WRANGLER_SEND_METRICS="false", NO_COLOR="1", FORCE_COLOR="0")
    p = subprocess.run([NODE, WRANGLER, *args], capture_output=True, text=True, encoding="utf-8",
                       errors="replace", env=env, cwd=HERE, timeout=timeout)
    out = (p.stdout or "") + (p.stderr or "")
    for line in out.splitlines():
        if line.strip():
            log(line)
    return p.returncode, out


def check_cloudflare():
    code, out = wrangler("whoami", timeout=120)
    m = re.search(r"associated with the email (\S+?@\S+?)\.?\s", out)
    logged = code == 0 and "not authenticated" not in out.lower()
    STATE["cloudflare"] = {"checked": True, "logged": logged, "account": m.group(1) if m else ""}


def task_login():
    STATE["busy"] = "conectando"
    try:
        log("Abrindo o navegador para entrar no Cloudflare...")
        wrangler("login", timeout=600)
        check_cloudflare()
    finally:
        STATE["busy"] = None


def task_publish():
    # espera o processamento terminar
    while STATE["dirty"] or STATE["busy"] == "processando":
        time.sleep(1)
    with LOCK:
        STATE["busy"] = "publicando"
        STATE["error"] = ""
        try:
            cfg = tool.load_config()
            project = cfg.get("cloudflare_projeto") or "alanamizo"
            code, out = wrangler("pages", "project", "create", project, "--production-branch", "main", timeout=120)
            if code != 0 and "already exists" not in out.lower() and "8000002" not in out:
                log("(aviso) não foi possível criar o projeto; tentando publicar mesmo assim")
            code, out = wrangler("pages", "deploy", SITE, "--project-name", project, "--branch", "main",
                                 "--commit-dirty=true")
            if code != 0:
                if "more than one account" in out.lower():
                    STATE["error"] = "Sua conta tem mais de um 'account' no Cloudflare. Peça ajuda para configurar."
                elif "authenticat" in out.lower() or "login" in out.lower():
                    STATE["error"] = "Conecte ao Cloudflare primeiro (aba Configurações)."
                else:
                    STATE["error"] = "Não foi possível publicar. Veja os detalhes técnicos abaixo."
                return
            cfg["ultima_publicacao"] = time.strftime("%d/%m/%Y %H:%M")
            cfg["endereco"] = f"https://{project}.pages.dev"
            tool.save_config(cfg)
            log(f"PUBLICADO! {cfg['endereco']}")
        except Exception as e:  # noqa: BLE001
            STATE["error"] = f"Erro ao publicar: {e}"
            log(traceback.format_exc())
        finally:
            STATE["busy"] = None


# ---------------------------------------------------------------- arquivos e nomes
BAD = re.compile(r'[\\/:*?"<>|\[\]]')


def move(src, dst):
    """No Windows um arquivo sendo lido não pode ser renomeado: tenta de novo por alguns segundos."""
    for attempt in range(40):
        try:
            return os.replace(src, dst)
        except PermissionError:
            if attempt == 39:
                raise
            time.sleep(0.25)


def clean(s):
    return BAD.sub("", (s or "").replace(" - ", " – ")).strip()


def compose(n, title, kind, tags, ext):
    name = f"{n:02d} {clean(title) or 'Sem título'}"
    if clean(kind):
        name += f" - {clean(kind)}"
    for t in tags:
        name += f" [{tool.slugify(t)}]"
    return name + ext.lower()


def label_of(folder):
    return re.sub(r"^\s*\d+[\s._-]*", "", folder).strip()


def categories():
    return [d for d in sorted(os.listdir(FOTOS))
            if os.path.isdir(os.path.join(FOTOS, d)) and not d.startswith(("_", "."))]


def safe_join(base, *parts):
    p = os.path.realpath(os.path.join(base, *parts))
    if not p.startswith(os.path.realpath(base) + os.sep) and p != os.path.realpath(base):
        raise ValueError("caminho inválido")
    return p


def renumber(folder, ordered):
    """Renomeia os arquivos para 01, 02, ... na ordem dada (sem colisões)."""
    temps = []
    for i, f in enumerate(ordered):
        tmp = os.path.join(folder, f".tmp{i}_{f}")
        move(os.path.join(folder, f), tmp)
        temps.append((tmp, f))
    result = []
    for n, (tmp, f) in enumerate(temps, 1):
        title, kind, tags = tool.parse_name(os.path.splitext(f)[0])
        new = compose(n, title, kind, tags, os.path.splitext(f)[1])
        move(tmp, os.path.join(folder, new))
        result.append(new)
    return result


def to_trash(path):
    os.makedirs(LIXEIRA, exist_ok=True)
    dest = os.path.join(LIXEIRA, time.strftime("%Y%m%d-%H%M%S_") + os.path.basename(path))
    move(path, dest)


def thumb(path, size=360):
    os.makedirs(CACHE, exist_ok=True)
    key = hashlib.md5(f"{path}{os.path.getmtime(path)}{size}".encode()).hexdigest()
    out = os.path.join(CACHE, key + ".jpg")
    if not os.path.exists(out):
        with Image.open(path) as raw:
            im = ImageOps.exif_transpose(raw).convert("RGB")
        im.thumbnail((size, size))
        im.save(out, "JPEG", quality=80)
    return out


def video_poster(video_file=None):
    """Capa gerada no site para um vídeo da pasta videos (ou a do vídeo de apresentação)."""
    if video_file is None:
        p = os.path.join(SITE, "video", "apresentacao.jpg")
    else:
        p = os.path.join(SITE, "video", tool.media_id("filme", os.path.join(VIDEOS, video_file)) + ".jpg")
    return p if os.path.exists(p) else None


def snapshot():
    cats = []
    for d in categories():
        items = []
        for f in tool.files(os.path.join(FOTOS, d), tool.FOTO_EXT):
            title, kind, tags = tool.parse_name(os.path.splitext(f)[0])
            items.append({"file": f, "title": title, "kind": kind, "tags": tags})
        cats.append({"folder": d, "label": label_of(d), "slug": tool.slugify(label_of(d)), "photos": items})
    vids = []
    for f in tool.files(VIDEOS, tool.VIDEO_EXT):
        stem = os.path.splitext(f)[0]
        title, kind, _ = tool.parse_name(stem)
        vids.append({"file": f, "title": title, "kind": kind, "ready": bool(video_poster(f))})
    intro = tool.find_with_ext(os.path.join(DESTAQUES, "apresentacao"), tool.VIDEO_EXT)
    cfg = tool.load_config()
    return {
        "categories": cats, "videos": vids,
        "destaques": {
            "capa": bool(tool.find_with_ext(os.path.join(DESTAQUES, "capa"), tool.FOTO_EXT)),
            "sobre": bool(tool.find_with_ext(os.path.join(DESTAQUES, "sobre"), tool.FOTO_EXT)),
            "apresentacao": os.path.basename(intro) if intro else "",
            "apresentacao_ready": os.path.exists(os.path.join(SITE, "video", "apresentacao.mp4")),
        },
        "config": cfg,
        "status": {k: STATE[k] for k in ("busy", "dirty", "error", "cloudflare")} | {"log": STATE["log"][-80:]},
    }


# ---------------------------------------------------------------- ações
def act(action, d):
    if action == "photo_update":
        folder = safe_join(FOTOS, d["cat"])
        f = d["file"]
        title, kind, tags = tool.parse_name(os.path.splitext(f)[0])
        tags = [t for t in tags if t != "eventos"] + (["eventos"] if d.get("eventos") else [])
        new_cat = d.get("newcat") or d["cat"]
        if new_cat != d["cat"]:
            dest = safe_join(FOTOS, new_cat)
            n = len(tool.files(dest, tool.FOTO_EXT)) + 1
            move(os.path.join(folder, f),
                       os.path.join(dest, compose(n, d.get("title", title), d.get("kind", kind), tags, os.path.splitext(f)[1])))
            renumber(folder, tool.files(folder, tool.FOTO_EXT))
        else:
            m = re.match(r"^\s*(\d+)", f)
            move(os.path.join(folder, f),
                       os.path.join(folder, compose(int(m.group(1)) if m else 99, d.get("title", title),
                                                    d.get("kind", kind), tags, os.path.splitext(f)[1])))
            renumber(folder, tool.files(folder, tool.FOTO_EXT))

    elif action in ("photo_move", "video_move"):
        folder = safe_join(FOTOS, d["cat"]) if action == "photo_move" else VIDEOS
        exts = tool.FOTO_EXT if action == "photo_move" else tool.VIDEO_EXT
        items = tool.files(folder, exts)
        i = items.index(d["file"])
        j = max(0, min(len(items) - 1, i + int(d["dir"])))
        items[i], items[j] = items[j], items[i]
        if action == "photo_move":
            renumber(folder, items)
        else:
            renumber_videos(items)

    elif action == "photo_delete":
        folder = safe_join(FOTOS, d["cat"])
        to_trash(os.path.join(folder, d["file"]))
        renumber(folder, tool.files(folder, tool.FOTO_EXT))

    elif action == "video_update":
        f = d["file"]
        m = re.match(r"^\s*(\d+)", f)
        new = compose(int(m.group(1)) if m else 99, d["title"], d.get("kind", ""), [], os.path.splitext(f)[1])
        cover = tool.find_with_ext(os.path.join(VIDEOS, os.path.splitext(f)[0]), tool.FOTO_EXT)
        move(os.path.join(VIDEOS, f), os.path.join(VIDEOS, new))
        if cover:
            move(cover, os.path.join(VIDEOS, os.path.splitext(new)[0] + os.path.splitext(cover)[1]))

    elif action == "video_delete":
        stem = os.path.splitext(d["file"])[0]
        to_trash(os.path.join(VIDEOS, d["file"]))
        cover = tool.find_with_ext(os.path.join(VIDEOS, stem), tool.FOTO_EXT)
        if cover:
            to_trash(cover)
        renumber_videos()

    elif action == "intro_delete":
        intro = tool.find_with_ext(os.path.join(DESTAQUES, "apresentacao"), tool.VIDEO_EXT)
        if intro:
            to_trash(intro)

    elif action == "cat_create":
        label = clean(d["label"])
        if not label:
            raise ValueError("Digite um nome para a categoria.")
        if any(tool.slugify(label_of(c)) == tool.slugify(label) for c in categories()):
            raise ValueError("Já existe uma categoria com esse nome.")
        os.makedirs(os.path.join(FOTOS, f"{len(categories()) + 1} {label}"))
        return  # pasta vazia não muda o site

    elif action == "cat_move":
        cats = categories()
        i = cats.index(d["cat"])
        j = max(0, min(len(cats) - 1, i + int(d["dir"])))
        cats[i], cats[j] = cats[j], cats[i]
        renumber_cats(cats)

    elif action == "cat_rename":
        label = clean(d["label"])
        m = re.match(r"^\s*(\d+)", d["cat"])
        move(safe_join(FOTOS, d["cat"]), os.path.join(FOTOS, f"{m.group(1) if m else 9} {label}"))

    elif action == "cat_delete":
        folder = safe_join(FOTOS, d["cat"])
        if tool.files(folder, tool.FOTO_EXT):
            raise ValueError("Só é possível apagar uma categoria vazia. Remova ou mova as fotos antes.")
        os.rmdir(folder)
        renumber_cats(categories())
        return

    elif action == "config":
        cfg = tool.load_config()
        for k in ("whatsapp", "instagram", "email", "cloudflare_projeto"):
            if k in d:
                v = d[k].strip()
                if k == "whatsapp":
                    v = re.sub(r"\D", "", v)
                    if v and not v.startswith("55"):
                        v = "55" + v
                if k == "instagram":
                    v = v.lstrip("@").replace("https://instagram.com/", "").replace("https://www.instagram.com/", "").strip("/")
                if k == "cloudflare_projeto":
                    v = tool.slugify(v) or "alanamizo"
                cfg[k] = v
        tool.save_config(cfg)

    elif action == "build":
        pass
    elif action == "publish":
        threading.Thread(target=task_publish, daemon=True).start()
        return
    elif action == "login":
        threading.Thread(target=task_login, daemon=True).start()
        return
    else:
        raise ValueError("ação desconhecida")
    request_build()


def renumber_cats(cats):
    """Renomeia as pastas de categoria para 1, 2, 3... na ordem dada."""
    for n, c in enumerate(cats, 1):
        move(os.path.join(FOTOS, c), os.path.join(FOTOS, f".tmp{n}_{c}"))
    for n, c in enumerate(cats, 1):
        move(os.path.join(FOTOS, f".tmp{n}_{c}"), os.path.join(FOTOS, f"{n} {label_of(c)}"))


def renumber_videos(order=None):
    """Renumera os vídeos levando junto a capa (imagem de mesmo nome) de cada um."""
    vids = order or tool.files(VIDEOS, tool.VIDEO_EXT)
    covers = {os.path.splitext(v)[0]: tool.find_with_ext(os.path.join(VIDEOS, os.path.splitext(v)[0]), tool.FOTO_EXT)
              for v in vids}
    new = renumber(VIDEOS, vids)
    for old, nv in zip(vids, new):
        c = covers[os.path.splitext(old)[0]]
        if c and os.path.exists(c):
            move(c, os.path.join(VIDEOS, os.path.splitext(nv)[0] + os.path.splitext(c)[1]))


def upload(q, rfile, length):
    """Recebe 1 arquivo por requisição, gravando em partes (aguenta vídeos grandes)."""
    kind = q.get("kind")
    name = unquote(q.get("name", "arquivo.jpg"))
    ext = os.path.splitext(name)[1].lower() or ".jpg"
    if kind == "photo":
        if ext not in tool.FOTO_EXT:
            raise ValueError(f"'{name}': use JPG ou PNG. (Fotos HEIC do iPhone: exporte como JPG.)")
        folder = safe_join(FOTOS, q["cat"])
        items = tool.files(folder, tool.FOTO_EXT)
        tags = ["eventos"] if q.get("eventos") == "1" else []
        dest_name = compose(len(items) + 1, q.get("title") or os.path.splitext(name)[0], q.get("type", ""), tags, ext)
    elif kind == "video":
        if ext not in tool.VIDEO_EXT:
            raise ValueError(f"'{name}': use vídeo MP4 ou MOV.")
        folder = VIDEOS
        items = tool.files(folder, tool.VIDEO_EXT)
        dest_name = compose(len(items) + 1, q.get("title") or os.path.splitext(name)[0], q.get("type", ""), [], ext)
    elif kind in ("capa", "sobre", "apresentacao", "videocapa"):
        valid = tool.VIDEO_EXT if kind == "apresentacao" else tool.FOTO_EXT
        if ext not in valid:
            raise ValueError(f"'{name}': formato não aceito aqui.")
        if kind == "videocapa":
            folder, stem = VIDEOS, os.path.splitext(q["video"])[0]
        else:
            folder, stem = DESTAQUES, kind
        old = tool.find_with_ext(os.path.join(folder, stem), valid)
        if old:
            to_trash(old)
        dest_name, items = stem + ext, None
    else:
        raise ValueError("tipo de envio inválido")

    os.makedirs(folder, exist_ok=True)
    tmp = os.path.join(folder, f".upload_{time.time_ns()}{ext}")
    remaining = length
    with open(tmp, "wb") as fh:
        while remaining > 0:
            chunk = rfile.read(min(1 << 20, remaining))
            if not chunk:
                break
            fh.write(chunk)
            remaining -= len(chunk)
    if remaining:
        os.remove(tmp)
        raise ValueError("envio interrompido")
    move(tmp, os.path.join(folder, dest_name))

    if kind in ("photo", "video") and q.get("pos") == "start":
        exts = tool.FOTO_EXT if kind == "photo" else tool.VIDEO_EXT
        order = [dest_name] + [f for f in tool.files(folder, exts) if f != dest_name]
        if kind == "photo":
            renumber(folder, order)
        else:
            renumber_videos(order)
    request_build()


# ---------------------------------------------------------------- HTTP
TYPES = {".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".js": "application/javascript; charset=utf-8",
         ".json": "application/json", ".svg": "image/svg+xml", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
         ".png": "image/png", ".mp4": "video/mp4", ".ico": "image/x-icon"}


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def send(self, code, body, ctype="application/json"):
        if isinstance(body, (dict, list)):
            body = json.dumps(body, ensure_ascii=False).encode()
        elif isinstance(body, str):
            body = body.encode()
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def send_file(self, path):
        if not os.path.isfile(path):
            return self.send(404, "não encontrado", "text/plain")
        size = os.path.getsize(path)
        ctype = TYPES.get(os.path.splitext(path)[1].lower(), "application/octet-stream")
        rng = self.headers.get("Range")
        start, end = 0, size - 1
        if rng and rng.startswith("bytes="):  # vídeos precisam de Range para tocar
            a, _, b = rng[6:].partition("-")
            start = int(a or 0)
            end = int(b) if b else size - 1
            self.send_response(206)
            self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
        else:
            self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(end - start + 1))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        with open(path, "rb") as fh:
            fh.seek(start)
            left = end - start + 1
            while left > 0:
                chunk = fh.read(min(1 << 20, left))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                    return
                left -= len(chunk)

    def do_GET(self):
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        path = unquote(u.path)
        try:
            if path in ("/painel", "/painel/"):
                return self.send_file(os.path.join(UI, "index.html"))
            if path.startswith("/painel/"):
                return self.send_file(safe_join(UI, path[len("/painel/"):]))
            if path == "/api/state":
                return self.send(200, snapshot())
            if path == "/api/thumb":
                kind = q.get("kind")
                if kind == "photo":
                    src = safe_join(FOTOS, q["cat"], q["file"])
                elif kind == "destaque":
                    src = tool.find_with_ext(os.path.join(DESTAQUES, q["name"]), tool.FOTO_EXT)
                elif kind == "video":
                    stem = os.path.splitext(q["file"])[0]
                    src = tool.find_with_ext(os.path.join(VIDEOS, stem), tool.FOTO_EXT) or video_poster(q["file"])
                elif kind == "apresentacao":
                    src = tool.find_with_ext(os.path.join(DESTAQUES, "apresentacao"), tool.FOTO_EXT) \
                        or video_poster()
                else:
                    src = None
                if not src:
                    return self.send(404, "sem imagem", "text/plain")
                return self.send_file(thumb(src))
            # prévia do site
            rel = path.lstrip("/") or "index.html"
            target = safe_join(SITE, rel)
            if os.path.isdir(target):
                target = os.path.join(target, "index.html")
            return self.send_file(target)
        except (ValueError, KeyError, FileNotFoundError) as e:
            return self.send(404, str(e), "text/plain")

    def do_POST(self):
        if self.headers.get("Origin") not in (None, f"http://127.0.0.1:{PORT}", f"http://localhost:{PORT}"):
            return self.send(403, {"error": "origem não permitida"})
        u = urlparse(self.path)
        q = {k: v[0] for k, v in parse_qs(u.query).items()}
        length = int(self.headers.get("Content-Length") or 0)
        try:
            if u.path == "/api/upload":
                upload(q, self.rfile, length)
            elif u.path.startswith("/api/"):
                data = json.loads(self.rfile.read(length) or b"{}")
                act(u.path[len("/api/"):], data)
            else:
                return self.send(404, {"error": "não encontrado"})
            return self.send(200, {"ok": True})
        except (ValueError, KeyError, OSError) as e:
            return self.send(400, {"error": str(e)})


def main():
    os.makedirs(FOTOS, exist_ok=True)
    os.makedirs(VIDEOS, exist_ok=True)
    os.makedirs(DESTAQUES, exist_ok=True)
    try:
        server = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        print("O painel já está aberto. Abrindo no navegador...")
        webbrowser.open(f"http://127.0.0.1:{PORT}/painel")
        return
    threading.Thread(target=check_cloudflare, daemon=True).start()
    request_build()
    url = f"http://127.0.0.1:{PORT}/painel"
    print(f"\n  Painel aberto em {url}\n  Deixe esta janela aberta enquanto usa o painel.\n  Para fechar, feche esta janela.\n")
    if not os.environ.get("PAINEL_SEM_NAVEGADOR"):
        webbrowser.open(url)
    server.serve_forever()


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    main()
