"""Gera seed.sql (conteúdo inicial do banco) a partir de data_inicial.js e cria a senha do painel.

Uso: python gerar_seed.py  -> escreve seed.sql e mostra a senha gerada.
"""
import base64, hashlib, json, os, re, secrets

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "data_inicial.js")


def read_globals(path):
    text = open(path, encoding="utf-8").read()
    out = {}
    for name in ("SITE", "CATEGORIES", "PHOTOS", "VIDEOS"):
        m = re.search(rf"window\.{name} = (.*?);\n(?=window\.|\Z)", text, re.S)
        out[name] = json.loads(m.group(1))
    return out


def q(s):
    return "'" + str(s).replace("'", "''") + "'"


def main():
    g = read_globals(DATA)
    lines = ["DELETE FROM photos;", "DELETE FROM categories;", "DELETE FROM videos;"]
    cat_ids = {}
    for n, c in enumerate(g["CATEGORIES"], 1):
        cat_ids[c["slug"]] = n
        lines.append(f"INSERT INTO categories (id, slug, label, position) VALUES ({n}, {q(c['slug'])}, {q(c['label'])}, {n - 1});")
    pos = {}
    for p in g["PHOTOS"]:
        cid = cat_ids[p["serie"]]
        pos[cid] = pos.get(cid, -1) + 1
        lines.append(
            "INSERT INTO photos (id, cat_id, title, kind, tags, w, h, full, thumb, position) VALUES "
            f"({q(p['id'])}, {cid}, {q(p['title'])}, {q(p['kind'])}, {q(json.dumps(p.get('tags', [])))}, {p['w']}, {p['h']}, "
            f"{q('/img/full/' + p['id'] + '.jpg')}, {q('/img/thumb/' + p['id'] + '.jpg')}, {pos[cid]});")
    for n, v in enumerate(g["VIDEOS"]):
        lines.append(
            "INSERT INTO videos (id, type, ref, poster, title, kind, vertical, position) VALUES "
            f"({q(v['id'])}, 'file', {q('/video/' + v['id'] + '.mp4')}, {q('/video/' + v['id'] + '.jpg')}, "
            f"{q(v['title'])}, {q(v['kind'])}, {1 if v['h'] > v['w'] else 0}, {n});")

    contact = g["SITE"]["contact"]
    password = "amizo-" + secrets.token_urlsafe(9).replace("_", "x").replace("-", "y")
    salt = secrets.token_bytes(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 100000)
    settings = {
        "whatsapp": contact.get("whatsapp", ""), "instagram": contact.get("instagram", ""), "email": contact.get("email", ""),
        "admin_password": f"pbkdf2$100000${base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}",
        "session_secret": secrets.token_urlsafe(48),
    }
    for k, v in settings.items():
        lines.append(f"INSERT INTO settings (key, value) VALUES ({q(k)}, {q(v)}) ON CONFLICT(key) DO UPDATE SET value = excluded.value;")

    with open(os.path.join(HERE, "seed.sql"), "w", encoding="utf-8") as fh:
        fh.write("\n".join(lines) + "\n")
    print(f"seed.sql: {len(g['CATEGORIES'])} categorias, {len(g['PHOTOS'])} fotos, {len(g['VIDEOS'])} vídeos")
    print(f"SENHA DO PAINEL: {password}")


if __name__ == "__main__":
    main()
