/**
 * API do site Amizo Produções Audiovisuais (Cloudflare Pages Functions).
 *   GET  /api/site-data      -> dados públicos do site (JS)
 *   POST /api/parceria       -> formulário público de parcerias
 *   GET  /api/cupom?c=CODIGO -> confere um código de parceria (usado no orçamento)
 *   POST /api/login | logout -> sessão do painel
 *   *    /api/admin/...      -> ações do painel (exige login)
 * Banco: env.DB (D1). Arquivos enviados: env.MEDIA (KV), servidos em /m/<chave>.
 */

const NO_STORE = { "cache-control": "no-store" };
const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", ...NO_STORE, ...headers } });

class HttpError extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}
const fail = (msg, status) => { throw new HttpError(msg, status); };

export async function onRequest({ request, env, params }) {
  const route = (params.route || []).join("/");
  const method = request.method;
  try {
    // "return await" para que os erros caiam no catch abaixo
    if (method === "GET" && route === "site-data") return await siteData(env);
    if (method === "GET" && route === "cupom") return await cupom(request, env);
    if (method !== "GET") {
      // bloqueia envios vindos de outros sites (compara com o endereço que o navegador usou)
      const origin = request.headers.get("Origin");
      if (origin && new URL(origin).host !== request.headers.get("Host")) fail("Origem não permitida.", 403);
    }
    if (method === "POST" && route === "login") return await login(request, env);
    if (method === "POST" && route === "parceria") return await partnerSubmit(request, env);
    if (method === "POST" && route === "logout") return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
    if (route.startsWith("admin/")) {
      if (!(await sessionValid(request, env))) fail("Sua sessão expirou. Entre novamente.", 401);
      return await admin(route.slice(6), request, env);
    }
    fail("Não encontrado.", 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Erro inesperado: " + (e.message || e) }, 500);
  }
}

/* ------------------------------------------------------------------ util */
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const b64url = (buf) => b64(buf).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

// comparação em tempo constante (não revela, pelo tempo de resposta, quantos caracteres batem)
function safeEqual(a, b) {
  a = String(a); b = String(b);
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return diff === 0;
}

// confere tamanho e se o arquivo é mesmo um JPEG (começa com FF D8 FF)
async function readJpeg(file, maxBytes, label) {
  if (!(file instanceof File)) fail(`${label}: arquivo não recebido.`);
  if (file.size > maxBytes) fail(`${label}: arquivo grande demais.`);
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf, 0, Math.min(3, buf.byteLength));
  if (b[0] !== 0xff || b[1] !== 0xd8 || b[2] !== 0xff) fail(`${label}: formato inválido.`);
  return buf;
}

// logo: aceita PNG (transparência), JPEG ou WebP. SVG não, porque pode carregar código.
async function readLogo(file) {
  if (!(file instanceof File)) fail("Logo: arquivo não recebido.");
  if (file.size > 2e6) fail("Logo: arquivo grande demais (máximo 2 MB).");
  const buf = await file.arrayBuffer();
  const b = new Uint8Array(buf, 0, Math.min(12, buf.byteLength));
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { buf, type: "image/png", ext: "png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { buf, type: "image/jpeg", ext: "jpg" };
  if (b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45) return { buf, type: "image/webp", ext: "webp" };
  fail("Logo: use PNG, JPG ou WebP.");
}

function slugify(s) {
  return String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
}
const clean = (s, max = 80) => String(s ?? "").replace(/[<>]/g, "").trim().slice(0, max);

async function getSetting(env, key, fallback = "") {
  const row = await env.DB.prepare("SELECT value FROM settings WHERE key = ?").bind(key).first();
  return row ? row.value : fallback;
}
const setSetting = (env, key, value) =>
  env.DB.prepare("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(key, value).run();

/* ------------------------------------------------------------------ sessão */
async function hmac(env, data) {
  const secret = await getSetting(env, "session_secret");
  if (!secret) fail("Painel não configurado.", 500);
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(await crypto.subtle.sign("HMAC", key, enc.encode(data)));
}
function cookie(value, maxAge) {
  return `aa_session=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
async function sessionValid(request, env) {
  const m = (request.headers.get("cookie") || "").match(/(?:^|;\s*)aa_session=([^;]+)/);
  if (!m) return false;
  const [exp, sig] = m[1].split(".");
  if (!exp || !sig || Number(exp) < Date.now() / 1000) return false;
  return safeEqual(sig, await hmac(env, exp));
}
async function pbkdf2(password, salt, iterations) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256));
}
async function checkPassword(env, password) {
  const [, iter, salt, hash] = (await getSetting(env, "admin_password")).split("$");
  if (!hash) return false;
  return safeEqual(await pbkdf2(password, unb64(salt), Number(iter)), hash);
}
async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return `pbkdf2$100000$${b64(salt)}$${await pbkdf2(password, salt, 100000)}`;
}

async function login(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare("DELETE FROM login_attempts WHERE ts < ?").bind(now - 900).run();
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM login_attempts WHERE ip = ?").bind(ip).first();
  if (n >= 8) fail("Muitas tentativas. Espere 15 minutos e tente de novo.", 429);
  const { password } = await request.json();
  if (!(await checkPassword(env, String(password || "")))) {
    await env.DB.prepare("INSERT INTO login_attempts (ip, ts) VALUES (?, ?)").bind(ip, now).run();
    fail("Senha incorreta.", 401);
  }
  await env.DB.prepare("DELETE FROM login_attempts WHERE ip = ?").bind(ip).run();
  const maxAge = 60 * 60 * 24 * 30;
  const exp = String(now + maxAge);
  return json({ ok: true }, 200, { "set-cookie": cookie(`${exp}.${await hmac(env, exp)}`, maxAge) });
}

/* ------------------------------------------------------------------ dados públicos */
async function loadAll(env) {
  const [cats, photos, videos, settings] = await env.DB.batch([
    env.DB.prepare("SELECT * FROM categories ORDER BY position, id"),
    env.DB.prepare("SELECT p.* FROM photos p JOIN categories c ON c.id = p.cat_id ORDER BY c.position, c.id, p.position, p.created"),
    env.DB.prepare("SELECT * FROM videos ORDER BY position"),
    env.DB.prepare("SELECT key, value FROM settings WHERE key NOT IN ('admin_password', 'session_secret')"),
  ]);
  return {
    cats: cats.results,
    photos: photos.results.map((p) => ({ ...p, tags: JSON.parse(p.tags || "[]") })),
    videos: videos.results,
    settings: Object.fromEntries(settings.results.map((r) => [r.key, r.value])),
  };
}

async function siteData(env) {
  const { cats, photos, videos, settings: s } = await loadAll(env);
  const slugOf = Object.fromEntries(cats.map((c) => [c.id, c.slug]));
  const used = new Set(photos.map((p) => p.cat_id));
  const categories = cats.filter((c) => used.has(c.id)).map((c) => ({ slug: c.slug, label: c.label }));
  const known = new Set(categories.map((c) => c.slug));
  for (const p of photos) for (const t of p.tags) {
    if (!known.has(t)) { known.add(t); categories.push({ slug: t, label: t[0].toUpperCase() + t.slice(1) }); }
  }
  const out = {
    SITE: {
      contact: { whatsapp: s.whatsapp || "", whatsappLink: s.whatsapp_link || "", instagram: s.instagram || "", email: s.email || "" },
      heroVideo: s.intro_yt ? { yt: s.intro_yt } : "",
      capa: s.capa || "", sobre: s.sobre || "",
      alanna: { cargo: s.alanna_cargo || "", bio: s.alanna_bio || "", foto: s.sobre_alanna || "" },
      logo: s.logo || "", logoOnly: s.logo_only === "1",
    },
    PARTNERS: await publicPartners(env),
    CATEGORIES: categories,
    PHOTOS: photos.map((p) => ({ id: p.id, serie: slugOf[p.cat_id], tags: p.tags.filter((t) => t !== slugOf[p.cat_id]),
      title: p.title, kind: p.kind, w: p.w, h: p.h, thumb: p.thumb, full: p.full })),
    VIDEOS: videos.map((v) => ({ id: v.id, type: v.type, ref: v.ref, poster: v.poster, title: v.title, kind: v.kind, vertical: !!v.vertical })),
  };
  const js = Object.entries(out).map(([k, v]) => `window.${k} = ${JSON.stringify(v)};`).join("\n");
  return new Response(js, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=20" } });
}

/* ------------------------------------------------------------------ painel */
async function admin(route, request, env) {
  const body = request.headers.get("content-type")?.includes("multipart/form-data")
    ? await request.formData()
    : request.method === "POST" ? await request.json().catch(() => ({})) : {};
  const get = (k) => (body instanceof FormData ? body.get(k) : body[k]);

  switch (route) {
    case "state": {
      const all = await loadAll(env);
      await ensurePartners(env);
      const { results } = await env.DB.prepare("SELECT * FROM partner_leads ORDER BY created DESC LIMIT 300").all();
      return json({ ...all, partners: results });
    }

    /* ---------- parcerias ---------- */
    case "partners/status": {
      const status = String(get("status"));
      if (!PARTNER_STATUS.includes(status)) fail("Situação inválida.");
      await env.DB.prepare("UPDATE partner_leads SET status = ?, notes = ? WHERE id = ?")
        .bind(status, clean(get("notes"), 1000), get("id")).run();
      return json({ ok: true });
    }
    case "partners/save": {
      await ensurePartners(env);
      const nome = clean(get("nome"));
      const area = clean(get("area"), 40);
      if (!nome) fail("Escreva o nome do parceiro.");
      if (!PARTNER_AREAS.includes(area)) fail("Escolha a área do parceiro.");
      const codigo = String(get("codigo") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
      if (codigo && codigo.length < 3) fail("O código precisa ter pelo menos 3 letras ou números.");
      const id = get("id") ? String(get("id")) : crypto.randomUUID();
      if (codigo) {
        const dup = await env.DB.prepare("SELECT id FROM partner_leads WHERE codigo = ? AND id <> ?").bind(codigo, id).first();
        if (dup) fail("Esse código já é de outro parceiro.");
      }
      const pct = Math.max(0, Math.min(50, Number(get("desconto_pct")) || 0));
      const validade = /^\d{4}-\d{2}-\d{2}$/.test(String(get("validade") || "")) ? String(get("validade")) : "";
      const status = PARTNER_STATUS.includes(String(get("status"))) ? String(get("status")) : "parceiro";
      const v = [nome, clean(get("empresa")), area, String(get("whatsapp") || "").replace(/\D/g, "").slice(0, 15),
        clean(get("instagram"), 60).replace(/^@/, ""), clean(get("cidade"), 60), codigo, clean(get("oferta"), 200), pct,
        get("publico") ? 1 : 0, validade, status, clean(get("notes"), 1000)];
      const exists = await env.DB.prepare("SELECT id FROM partner_leads WHERE id = ?").bind(id).first();
      if (exists) {
        await env.DB.prepare(`UPDATE partner_leads SET nome=?, empresa=?, area=?, whatsapp=?, instagram=?, cidade=?, codigo=?, oferta=?,
          desconto_pct=?, publico=?, validade=?, status=?, notes=? WHERE id=?`).bind(...v, id).run();
      } else {
        await env.DB.prepare(`INSERT INTO partner_leads (nome, empresa, area, whatsapp, instagram, cidade, codigo, oferta,
          desconto_pct, publico, validade, status, notes, id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`).bind(...v, id).run();
      }
      return json({ ok: true, id });
    }
    case "partners/delete": {
      await env.DB.prepare("DELETE FROM partner_leads WHERE id = ?").bind(get("id")).run();
      return json({ ok: true });
    }

    /* ---------- fotos ---------- */
    case "photos/add": {
      const cat = Number(get("cat"));
      const fullBuf = await readJpeg(get("full"), 8e6, "Foto");
      const thumbBuf = await readJpeg(get("thumb"), 3e6, "Miniatura");
      const exists = await env.DB.prepare("SELECT 1 FROM categories WHERE id = ?").bind(cat).first();
      if (!exists) fail("Categoria não encontrada.");
      const id = crypto.randomUUID();
      await env.MEDIA.put(`p/${id}.jpg`, fullBuf, { metadata: { type: "image/jpeg" } });
      await env.MEDIA.put(`p/${id}-t.jpg`, thumbBuf, { metadata: { type: "image/jpeg" } });
      const tags = get("eventos") === "1" ? ["eventos"] : [];
      const start = get("pos") === "start";
      const { m } = await env.DB.prepare("SELECT COALESCE(MAX(position), -1) AS m FROM photos WHERE cat_id = ?").bind(cat).first();
      const stmts = [];
      if (start) stmts.push(env.DB.prepare("UPDATE photos SET position = position + 1 WHERE cat_id = ?").bind(cat));
      stmts.push(env.DB.prepare("INSERT INTO photos (id, cat_id, title, kind, tags, w, h, full, thumb, position) VALUES (?,?,?,?,?,?,?,?,?,?)")
        .bind(id, cat, clean(get("title")) || "Sem título", clean(get("kind")), JSON.stringify(tags),
              Number(get("w")) || 2000, Number(get("h")) || 1333, `/m/p/${id}.jpg`, `/m/p/${id}-t.jpg`, start ? 0 : m + 1));
      await env.DB.batch(stmts);
      return json({ ok: true, id });
    }
    case "photos/update": {
      const p = await env.DB.prepare("SELECT * FROM photos WHERE id = ?").bind(get("id")).first();
      if (!p) fail("Foto não encontrada.");
      const tags = JSON.parse(p.tags).filter((t) => t !== "eventos").concat(get("eventos") ? ["eventos"] : []);
      let cat = p.cat_id, position = p.position;
      if (get("cat") && Number(get("cat")) !== p.cat_id) {
        cat = Number(get("cat"));
        const { m } = await env.DB.prepare("SELECT COALESCE(MAX(position), -1) AS m FROM photos WHERE cat_id = ?").bind(cat).first();
        position = m + 1;
      }
      await env.DB.prepare("UPDATE photos SET title = ?, kind = ?, tags = ?, cat_id = ?, position = ? WHERE id = ?")
        .bind(clean(get("title")) || p.title, clean(get("kind")), JSON.stringify(tags), cat, position, p.id).run();
      return json({ ok: true });
    }
    case "photos/move": {
      const p = await env.DB.prepare("SELECT cat_id FROM photos WHERE id = ?").bind(get("id")).first();
      if (!p) fail("Foto não encontrada.");
      const { results } = await env.DB.prepare("SELECT id FROM photos WHERE cat_id = ? ORDER BY position, created").bind(p.cat_id).all();
      await reorder(env, "photos", results.map((r) => r.id), get("id"), Number(get("dir")));
      return json({ ok: true });
    }
    case "photos/delete": {
      const p = await env.DB.prepare("SELECT * FROM photos WHERE id = ?").bind(get("id")).first();
      if (!p) fail("Foto não encontrada.");
      await env.DB.prepare("DELETE FROM photos WHERE id = ?").bind(p.id).run();
      await deleteMedia(env, p.full, p.thumb);
      return json({ ok: true });
    }

    /* ---------- categorias ---------- */
    case "categories/create": {
      const label = clean(get("label"), 40);
      if (!label) fail("Digite um nome para a categoria.");
      const slug = slugify(label);
      if (await env.DB.prepare("SELECT 1 FROM categories WHERE slug = ?").bind(slug).first()) fail("Já existe uma categoria com esse nome.");
      const { m } = await env.DB.prepare("SELECT COALESCE(MAX(position), -1) AS m FROM categories").first();
      const r = await env.DB.prepare("INSERT INTO categories (slug, label, position) VALUES (?, ?, ?)").bind(slug, label, m + 1).run();
      return json({ ok: true, id: r.meta.last_row_id });
    }
    case "categories/rename": {
      const label = clean(get("label"), 40);
      if (!label) fail("Digite um nome para a categoria.");
      const slug = slugify(label);
      const other = await env.DB.prepare("SELECT id FROM categories WHERE slug = ?").bind(slug).first();
      if (other && other.id !== Number(get("id"))) fail("Já existe uma categoria com esse nome.");
      await env.DB.prepare("UPDATE categories SET label = ?, slug = ? WHERE id = ?").bind(label, slug, Number(get("id"))).run();
      return json({ ok: true });
    }
    case "categories/move": {
      const { results } = await env.DB.prepare("SELECT id FROM categories ORDER BY position, id").all();
      await reorder(env, "categories", results.map((r) => r.id), Number(get("id")), Number(get("dir")));
      return json({ ok: true });
    }
    case "categories/delete": {
      const id = Number(get("id"));
      if (await env.DB.prepare("SELECT 1 FROM photos WHERE cat_id = ?").bind(id).first()) fail("Só é possível apagar uma categoria vazia.");
      await env.DB.prepare("DELETE FROM categories WHERE id = ?").bind(id).run();
      return json({ ok: true });
    }

    /* ---------- vídeos (YouTube) ---------- */
    case "videos/add": {
      const url = String(get("url") || "");
      const yt = youtubeId(url);
      if (!yt) fail("Link do YouTube não reconhecido. Copie o link pelo botão “Compartilhar” do YouTube.");
      const vertical = get("vertical") === true || get("vertical") === "1" || /\/shorts\//.test(url);
      const id = crypto.randomUUID();
      const start = get("pos") === "start";
      const { m } = await env.DB.prepare("SELECT COALESCE(MAX(position), -1) AS m FROM videos").first();
      const stmts = [];
      if (start) stmts.push(env.DB.prepare("UPDATE videos SET position = position + 1"));
      stmts.push(env.DB.prepare("INSERT INTO videos (id, type, ref, poster, title, kind, vertical, position) VALUES (?,?,?,?,?,?,?,?)")
        .bind(id, "youtube", yt, `https://i.ytimg.com/vi/${yt}/hqdefault.jpg`, clean(get("title")) || "Vídeo", clean(get("kind")), vertical ? 1 : 0, start ? 0 : m + 1));
      await env.DB.batch(stmts);
      return json({ ok: true });
    }
    case "videos/update": {
      await env.DB.prepare("UPDATE videos SET title = ?, kind = ?, vertical = ? WHERE id = ?")
        .bind(clean(get("title")) || "Vídeo", clean(get("kind")), get("vertical") ? 1 : 0, get("id")).run();
      return json({ ok: true });
    }
    case "videos/move": {
      const { results } = await env.DB.prepare("SELECT id FROM videos ORDER BY position").all();
      await reorder(env, "videos", results.map((r) => r.id), get("id"), Number(get("dir")));
      return json({ ok: true });
    }
    case "videos/delete": {
      await env.DB.prepare("DELETE FROM videos WHERE id = ?").bind(get("id")).run();
      return json({ ok: true });
    }

    /* ---------- destaques e configurações ---------- */
    case "highlight": {   // capa / sobre / sobre_alanna (multipart: kind, file)
      const kind = get("kind");
      if (!["capa", "sobre", "sobre_alanna"].includes(kind)) fail("Destaque inválido.");
      const buf = await readJpeg(get("file"), 8e6, "Foto");
      const key = `s/${kind}-${Date.now()}.jpg`;
      await env.MEDIA.put(key, buf, { metadata: { type: "image/jpeg" } });
      await deleteMedia(env, await getSetting(env, kind));
      await setSetting(env, kind, `/m/${key}`);
      return json({ ok: true });
    }
    case "logo": {        // multipart: file  |  json: { remove: true } ou { only: true/false }
      if (body instanceof FormData) {
        const { buf, type, ext } = await readLogo(get("file"));
        const key = `s/logo-${Date.now()}.${ext}`;
        await env.MEDIA.put(key, buf, { metadata: { type } });
        await deleteMedia(env, await getSetting(env, "logo"));
        await setSetting(env, "logo", `/m/${key}`);
      } else if (get("remove")) {
        await deleteMedia(env, await getSetting(env, "logo"));
        await setSetting(env, "logo", "");
      }
      if (get("only") !== undefined && get("only") !== null) await setSetting(env, "logo_only", get("only") === true || get("only") === "1" ? "1" : "0");
      return json({ ok: true });
    }
    case "settings": {
      const updates = {};
      if (get("whatsapp") !== undefined) {
        let w = String(get("whatsapp")).replace(/\D/g, "");
        if (w && !w.startsWith("55")) w = "55" + w;
        updates.whatsapp = w;
      }
      if (get("instagram") !== undefined)
        updates.instagram = String(get("instagram")).trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "");
      if (get("email") !== undefined) updates.email = clean(get("email"), 120);
      if (get("whatsapp_link") !== undefined) {
        const u = String(get("whatsapp_link")).trim();
        if (u && !/^https:\/\/(wa\.me|api\.whatsapp\.com)\/[\w\/?=&%.-]+$/.test(u)) fail("Link do WhatsApp inválido. Use o link wa.me do WhatsApp Business.");
        updates.whatsapp_link = u;
      }
      if (get("alanna_cargo") !== undefined) updates.alanna_cargo = clean(get("alanna_cargo"), 80);
      if (get("alanna_bio") !== undefined) updates.alanna_bio = clean(get("alanna_bio"), 3000);
      if (get("intro_url") !== undefined) {
        const u = String(get("intro_url")).trim();
        const yt = u ? youtubeId(u) : "";
        if (u && !yt) fail("Link do YouTube não reconhecido.");
        updates.intro_yt = yt;
      }
      for (const [k, v] of Object.entries(updates)) await setSetting(env, k, v);
      return json({ ok: true });
    }
    case "password": {
      if (!(await checkPassword(env, String(get("current") || "")))) fail("A senha atual está incorreta.");
      const next = String(get("next") || "");
      if (next.length < 8) fail("A nova senha precisa ter pelo menos 8 caracteres.");
      await setSetting(env, "admin_password", await hashPassword(next));
      return json({ ok: true });
    }
  }
  fail("Ação desconhecida.", 404);
}

async function reorder(env, table, ids, id, dir) {
  const i = ids.indexOf(id);
  if (i < 0) fail("Item não encontrado.");
  const j = Math.max(0, Math.min(ids.length - 1, i + dir));
  [ids[i], ids[j]] = [ids[j], ids[i]];
  await env.DB.batch(ids.map((x, n) => env.DB.prepare(`UPDATE ${table} SET position = ? WHERE id = ?`).bind(n, x)));
}

async function deleteMedia(env, ...urls) {
  for (const u of urls) if (u && u.startsWith("/m/")) await env.MEDIA.delete(u.slice(3));
}

function youtubeId(url) {
  const m = String(url).match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/))([A-Za-z0-9_-]{11})/);
  return m ? m[1] : "";
}

/* ------------------------------------------------------------------ parcerias (público) */
const PARTNER_STATUS = ["novo", "conversando", "parceiro", "arquivado"];
const PARTNER_AREAS = ["Estúdio fotográfico", "Maquiagem e cabelo", "Figurino e moda", "Cerimonial e eventos", "Espaço ou locação", "Agência ou marca", "Outro"];

const PARTNER_EXTRA = {
  instagram: "TEXT NOT NULL DEFAULT ''", codigo: "TEXT NOT NULL DEFAULT ''", oferta: "TEXT NOT NULL DEFAULT ''",
  desconto_pct: "REAL NOT NULL DEFAULT 0", publico: "INTEGER NOT NULL DEFAULT 0", validade: "TEXT NOT NULL DEFAULT ''",
};
let partnersReady = false;
async function ensurePartners(env) {
  if (partnersReady) return;
  await env.DB.prepare(`CREATE TABLE IF NOT EXISTS partner_leads (
    id TEXT PRIMARY KEY, nome TEXT NOT NULL, empresa TEXT NOT NULL DEFAULT '', area TEXT NOT NULL,
    whatsapp TEXT NOT NULL, cidade TEXT NOT NULL DEFAULT '', proposta TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'novo', notes TEXT NOT NULL DEFAULT '', ip TEXT NOT NULL DEFAULT '',
    created TEXT NOT NULL DEFAULT (datetime('now')))`).run();
  const { results } = await env.DB.prepare("PRAGMA table_info(partner_leads)").all();
  const have = new Set(results.map((r) => r.name));
  for (const [col, def] of Object.entries(PARTNER_EXTRA))
    if (!have.has(col)) await env.DB.prepare(`ALTER TABLE partner_leads ADD COLUMN ${col} ${def}`).run();
  partnersReady = true;
}

// parceiros que aparecem no site (marketing para eles): só os marcados como públicos e dentro da validade
async function publicPartners(env) {
  await ensurePartners(env);
  const { results } = await env.DB.prepare(`SELECT empresa, nome, area, instagram, oferta, codigo FROM partner_leads
    WHERE status = 'parceiro' AND publico = 1 AND (validade = '' OR validade >= date('now')) ORDER BY area, empresa, nome`).all();
  return results.map((r) => ({ nome: r.empresa || r.nome, area: r.area, instagram: r.instagram, oferta: r.oferta, codigo: r.codigo }));
}

async function cupom(request, env) {
  const c = (new URL(request.url).searchParams.get("c") || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 20);
  if (c.length < 3) fail("Código inválido.");
  await ensurePartners(env);
  const r = await env.DB.prepare(`SELECT empresa, nome, area, oferta, desconto_pct FROM partner_leads
    WHERE codigo = ? AND status = 'parceiro' AND (validade = '' OR validade >= date('now'))`).bind(c).first();
  if (!r) fail("Código não encontrado ou vencido.", 404);
  return json({ ok: true, codigo: c, parceiro: r.empresa || r.nome, area: r.area, oferta: r.oferta, desconto_pct: r.desconto_pct });
}

async function partnerSubmit(request, env) {
  const ip = request.headers.get("CF-Connecting-IP") || "local";
  const b = await request.json().catch(() => ({}));
  if (b.site) return json({ ok: true }); // armadilha para robôs: campo invisível preenchido
  if (!b.lgpd) fail("Marque a autorização de uso dos dados.");
  const nome = clean(b.nome), area = clean(b.area, 40), whatsapp = String(b.whatsapp || "").replace(/\D/g, "").slice(0, 15);
  if (!nome || !PARTNER_AREAS.includes(area) || whatsapp.length < 10) fail("Preencha nome, área e um WhatsApp com DDD.");
  await ensurePartners(env);
  const { n } = await env.DB.prepare("SELECT COUNT(*) AS n FROM partner_leads WHERE ip = ? AND created > datetime('now', '-1 day')").bind(ip).first();
  if (n >= 5) fail("Recebemos vários envios deste aparelho hoje. Fale com a gente pelo WhatsApp.", 429);
  await env.DB.prepare("INSERT INTO partner_leads (id, nome, empresa, area, whatsapp, cidade, proposta, ip) VALUES (?,?,?,?,?,?,?,?)")
    .bind(crypto.randomUUID(), nome, clean(b.empresa), area, whatsapp, clean(b.cidade, 60), clean(b.proposta, 1500), ip).run();
  return json({ ok: true });
}
