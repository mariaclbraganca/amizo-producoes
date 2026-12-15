"""
Publica o site/app da Amizo (pasta app/) no Cloudflare Pages: https://amizo-producoes.pages.dev
Mesmo modelo do app do Sylvio: conta Cloudflare da ACCA, credenciais lidas do .env, valores nunca mostrados.

Credenciais: CLOUDFLARE_API_TOKEN e CLOUDFLARE_ACCOUNT_ID, lidas do .env da raiz deste projeto;
se não estiverem lá, do .env do projeto da ACCA.

Uso:  python ferramentas\\publicar.py
"""
from __future__ import annotations

import json
import os
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PROJETO = "amizo-producoes"
API = "https://api.cloudflare.com/client/v4"
ENVS = [RAIZ / ".env", Path.home() / "Documents" / "ACCA" / "Entrega 24 - Analise de Dados das Plataformas"
        / "Analise de Dados Plataformas - Claude Code" / "analise-acca" / ".env"]
NODE = RAIZ / "ferramentas" / "node" / "node.exe"
WRANGLER = RAIZ / "ferramentas" / "cloudflare" / "node_modules" / "wrangler" / "bin" / "wrangler.js"


def ler(nome: str) -> str:
    for env in ENVS:
        if env.exists():
            for linha in env.read_text(encoding="utf-8").splitlines():
                if linha.startswith(nome + "=") and linha.split("=", 1)[1].strip():
                    return linha.split("=", 1)[1].strip().strip('"')
    valor = os.environ.get(nome, "").strip()
    if not valor:
        sys.exit(f"[parado] {nome} não está em nenhum .env")
    return valor


def chamar(metodo: str, caminho: str, token: str, corpo: dict | None = None) -> tuple[int, dict]:
    req = urllib.request.Request(API + caminho, method=metodo,
                                 data=json.dumps(corpo).encode() if corpo is not None else None,
                                 headers={"Authorization": f"Bearer {token}", "Content-Type": "application/json"})
    try:
        with urllib.request.urlopen(req, timeout=40) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except Exception:  # noqa: BLE001
            return e.code, {}


def erros(j: dict) -> str:
    return "; ".join(f"{e.get('code')}: {e.get('message')}" for e in j.get("errors", [])) or "sem detalhe"


def main() -> None:
    token, conta = ler("CLOUDFLARE_API_TOKEN"), ler("CLOUDFLARE_ACCOUNT_ID")

    # nada de segredo dentro do que vai ser publicado
    for f in (RAIZ / "app").rglob("*"):
        if f.is_file() and f.suffix in (".html", ".js", ".json", ".webmanifest", ".css"):
            if token in f.read_text(encoding="utf-8", errors="ignore"):
                sys.exit(f"[parado] o token apareceu em {f}")

    st, j = chamar("GET", f"/accounts/{conta}/pages/projects/{PROJETO}", token)
    if st == 404:
        st, j = chamar("POST", f"/accounts/{conta}/pages/projects", token, {"name": PROJETO, "production_branch": "main"})
        if st >= 300:
            sys.exit(f"[parado] não consegui criar o projeto: {erros(j)}")
        print(f"[ok] projeto {PROJETO} criado")
    elif st >= 300:
        sys.exit(f"[parado] Cloudflare respondeu {st}: {erros(j)}")

    # segredos do carteiro de avisos (google/segredos/push.json, fora do Git) -> variáveis secretas do projeto
    seg = RAIZ / "google" / "segredos" / "push.json"
    if seg.exists():
        d = json.loads(seg.read_text(encoding="utf-8"))
        vars_ = {k: {"type": "secret_text", "value": d[k]} for k in ("PUSH_TOKEN", "VAPID_JWK", "VAPID_SUB")}
        st, j = chamar("PATCH", f"/accounts/{conta}/pages/projects/{PROJETO}", token,
                       {"deployment_configs": {"production": {"env_vars": vars_}, "preview": {"env_vars": vars_}}})
        if st >= 300:
            sys.exit(f"[parado] não consegui gravar os segredos do carteiro: {erros(j)}")
        print("[ok] segredos do carteiro gravados no Cloudflare")
        for f in (RAIZ / "app").rglob("*"):
            if f.is_file() and f.suffix in (".html", ".js", ".json", ".webmanifest", ".css"):
                t = f.read_text(encoding="utf-8", errors="ignore")
                if d["PUSH_TOKEN"] in t or json.loads(d["VAPID_JWK"])["d"] in t:
                    sys.exit(f"[parado] um segredo do carteiro apareceu em {f}")

    # publica de dentro de app/: assim ignora o wrangler.toml e a pasta functions/ do site antigo
    amb = dict(os.environ, CLOUDFLARE_API_TOKEN=token, CLOUDFLARE_ACCOUNT_ID=conta, WRANGLER_SEND_METRICS="false", CI="1")
    r = subprocess.run([str(NODE), str(WRANGLER), "pages", "deploy", ".", "--project-name", PROJETO, "--branch", "main",
                        "--commit-dirty=true"], cwd=RAIZ / "app", env=amb, capture_output=True, text=True, encoding="utf-8", errors="replace")
    saida = (r.stdout + r.stderr).replace(token, "***")
    if r.returncode != 0:
        sys.exit("[parado] a publicação falhou:\n" + saida[-2000:])
    print("[ok] publicado")

    url = f"https://{PROJETO}.pages.dev/"
    try:
        with urllib.request.urlopen(url, timeout=30) as resp:
            html = resp.read().decode("utf-8", "ignore")
        print(f"[ok] {url} abre ({resp.status})" if "Amizo" in html else f"[atenção] {url} abriu, mas sem o conteúdo esperado")
    except Exception as e:  # noqa: BLE001
        print(f"[atenção] {url} ainda não abriu ({e}); o primeiro acesso pode levar 1 minuto")


if __name__ == "__main__":
    main()
