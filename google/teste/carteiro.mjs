// Testa o carteiro de avisos (app/functions/api/push.js) com um "celular de teste":
// o celular cria as chaves dele, o carteiro criptografa, e o celular precisa conseguir abrir a mensagem.
// Rodar: ferramentas\node\node.exe google\teste\carteiro.mjs
import { onRequestPost } from "../../app/functions/api/push.js";
import crypto from "node:crypto";

const sub = (b) => Buffer.from(b).toString("base64url");
let ok = 0, falhas = 0;
const check = (n, c, x) => { if (c) ok++; else { falhas++; console.log("  ✗ " + n, x ?? ""); } };

// remetente (VAPID)
const rem = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const env = { PUSH_TOKEN: "segredo-de-teste", VAPID_JWK: JSON.stringify(rem.privateKey.export({ format: "jwk" })), VAPID_SUB: "mailto:teste@amizo.test" };

// celular
const ua = crypto.createECDH("prime256v1"); ua.generateKeys();
const auth = crypto.randomBytes(16);
const inscricao = { endpoint: "https://fcm.googleapis.com/fcm/send/abc123", p256dh: sub(ua.getPublicKey()), auth: sub(auth) };

const enviados = [];
globalThis.fetch = async (url, o) => { enviados.push({ url, o }); return { status: 201 }; };
const pedido = (token, corpo) => ({ request: new Request("https://amizo.test/api/push", { method: "POST", headers: { "x-push-token": token }, body: JSON.stringify(corpo) }), env });

let r = await onRequestPost(pedido("errado", { subs: [inscricao] }));
check("senha errada é recusada", r.status === 401 && enviados.length === 0);

r = await onRequestPost(pedido("segredo-de-teste", { subs: [inscricao], titulo: "Comprovante de Pix", texto: "Mariana enviou o sinal de R$ 214,60.", url: "entrar.html" }));
const j = await r.json();
check("entregue", j.ok && j.resultados[0].status === 201, j);
const { url, o } = enviados[0];
check("vai para o endereço do celular", url === inscricao.endpoint);
check("cabeçalhos do padrão", o.headers["content-encoding"] === "aes128gcm" && o.headers.ttl === "86400");

// o celular abre a mensagem (RFC 8291)
const corpo = Buffer.from(o.body);
const salt = corpo.subarray(0, 16), idlen = corpo[20], asPub = corpo.subarray(21, 21 + idlen), cifrado = corpo.subarray(21 + idlen);
const segredo = ua.computeSecret(asPub);
const hk = (s, ikm, info, n) => Buffer.from(crypto.hkdfSync("sha256", ikm, s, info, n));
const ikm = hk(auth, segredo, Buffer.concat([Buffer.from("WebPush: info\0"), ua.getPublicKey(), asPub]), 32);
const cek = hk(salt, ikm, Buffer.from("Content-Encoding: aes128gcm\0"), 16);
const nonce = hk(salt, ikm, Buffer.from("Content-Encoding: nonce\0"), 12);
const dec = crypto.createDecipheriv("aes-128-gcm", cek, nonce);
dec.setAuthTag(cifrado.subarray(cifrado.length - 16));
const claro = Buffer.concat([dec.update(cifrado.subarray(0, cifrado.length - 16)), dec.final()]);
check("termina com o delimitador de registro", claro[claro.length - 1] === 2);
const msg = JSON.parse(claro.subarray(0, claro.length - 1).toString());
check("celular abre a mensagem", msg.titulo === "Comprovante de Pix" && /214,60/.test(msg.texto) && msg.url === "entrar.html", msg);

// assinatura VAPID confere com a chave pública do remetente
const [, t, k] = o.headers.authorization.match(/^vapid t=([^,]+), k=(.+)$/);
const [h64, c64, s64] = t.split(".");
const claims = JSON.parse(Buffer.from(c64, "base64url"));
check("aud é a origem do serviço de push", claims.aud === "https://fcm.googleapis.com" && claims.sub === "mailto:teste@amizo.test");
const pubDer = rem.publicKey.export({ format: "der", type: "spki" });
check("k é a chave pública do remetente", Buffer.compare(Buffer.from(k, "base64url"), pubDer.subarray(-65)) === 0);
check("assinatura válida", crypto.verify("sha256", Buffer.from(h64 + "." + c64), { key: rem.publicKey, dsaEncoding: "ieee-p1363" }, Buffer.from(s64, "base64url")));

globalThis.fetch = async () => ({ status: 410 });
r = await (await onRequestPost(pedido("segredo-de-teste", { subs: [inscricao], titulo: "x" }))).json();
check("inscrição vencida volta como 410", r.resultados[0].status === 410);

console.log(`\n${ok} certos, ${falhas} errados`);
process.exit(falhas ? 1 : 0);
