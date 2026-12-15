/**
 * Carteiro dos avisos no celular (Web Push), no Cloudflare Pages.
 * O servidor do Google decide QUEM avisar e chama esta função; ela criptografa cada mensagem
 * para o aparelho (RFC 8291, aes128gcm), assina com a chave do remetente (VAPID, RFC 8292) e entrega.
 *
 * Segredos do projeto no Cloudflare (nunca no GitHub): PUSH_TOKEN, VAPID_JWK, VAPID_SUB.
 * Pedido: POST /api/push  ·  cabeçalho x-push-token  ·  corpo { subs:[{endpoint,p256dh,auth}], titulo, texto, url }
 * Resposta: { ok, resultados:[{endpoint, status}] }  (404/410 = inscrição vencida: o Google desativa)
 */
const enc = new TextEncoder();
const b64u = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const deB64u = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const junta = (...partes) => { const t = partes.reduce((n, p) => n + p.length, 0), o = new Uint8Array(t); let i = 0; for (const p of partes) { o.set(p, i); i += p.length; } return o; };

async function hkdf(salt, ikm, info, bytes) {
  const k = await crypto.subtle.importKey("raw", ikm, "HKDF", false, ["deriveBits"]);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt, info }, k, bytes * 8));
}

/** Criptografa a mensagem para um aparelho (RFC 8291). */
export async function criptografar(texto, p256dhB64, authB64) {
  const uaPub = deB64u(p256dhB64), auth = deB64u(authB64);
  const par = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"]);
  const asPub = new Uint8Array(await crypto.subtle.exportKey("raw", par.publicKey));
  const uaKey = await crypto.subtle.importKey("raw", uaPub, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const segredo = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: uaKey }, par.privateKey, 256));
  const ikm = await hkdf(auth, segredo, junta(enc.encode("WebPush: info\0"), uaPub, asPub), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hkdf(salt, ikm, enc.encode("Content-Encoding: nonce\0"), 12);
  const chave = await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["encrypt"]);
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce }, chave, junta(enc.encode(texto), new Uint8Array([2]))));
  const rs = new Uint8Array([0, 0, 16, 0]); // 4096
  return junta(salt, rs, new Uint8Array([asPub.length]), asPub, cifrado);
}

/** Cabeçalho de autorização VAPID (JWT ES256) para o serviço de push do aparelho. */
export async function vapid(endpoint, jwkTexto, sub) {
  const jwk = JSON.parse(jwkTexto);
  const priv = await crypto.subtle.importKey("jwk", jwk, { name: "ECDSA", namedCurve: "P-256" }, false, ["sign"]);
  const pub = b64u(junta(new Uint8Array([4]), deB64u(jwk.x), deB64u(jwk.y)));
  const cab = b64u(enc.encode(JSON.stringify({ typ: "JWT", alg: "ES256" })));
  const corpo = b64u(enc.encode(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub })));
  const assinatura = await crypto.subtle.sign({ name: "ECDSA", hash: "SHA-256" }, priv, enc.encode(cab + "." + corpo));
  return `vapid t=${cab}.${corpo}.${b64u(assinatura)}, k=${pub}`;
}

function iguais(a, b) { // comparação em tempo constante
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0;
}

export async function onRequestPost({ request, env }) {
  if (!env.PUSH_TOKEN || !iguais(request.headers.get("x-push-token") || "", env.PUSH_TOKEN))
    return new Response(JSON.stringify({ ok: false, erro: "não autorizado" }), { status: 401, headers: { "content-type": "application/json" } });
  let dados;
  try { dados = await request.json(); } catch { return new Response('{"ok":false}', { status: 400 }); }
  const payload = JSON.stringify({ titulo: String(dados.titulo || "Amizo").slice(0, 80), texto: String(dados.texto || "").slice(0, 240), url: String(dados.url || "entrar.html").slice(0, 200) });
  const subs = Array.isArray(dados.subs) ? dados.subs.slice(0, 100) : [];
  const resultados = await Promise.all(subs.map(async (s) => {
    try {
      if (!/^https:\/\//.test(s.endpoint)) return { endpoint: s.endpoint, status: 400 };
      const corpo = await criptografar(payload, s.p256dh, s.auth);
      const r = await fetch(s.endpoint, { method: "POST", body: corpo, headers: {
        "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: "86400", urgency: "high",
        authorization: await vapid(s.endpoint, env.VAPID_JWK, env.VAPID_SUB || "mailto:contato@amizo.app") } });
      return { endpoint: s.endpoint, status: r.status };
    } catch (e) { return { endpoint: s.endpoint, status: 0 }; }
  }));
  return new Response(JSON.stringify({ ok: true, resultados }), { headers: { "content-type": "application/json" } });
}

export async function onRequest() {
  return new Response('{"ok":false,"erro":"use POST"}', { status: 405, headers: { "content-type": "application/json" } });
}
