/**
 * Testa o servidor (COLAR_NO_APPS_SCRIPT.gs) sem o Google: simula planilha, Drive, e-mail,
 * propriedades, cadeado e criptografia, e roda os fluxos de login de ponta a ponta.
 * Rodar:  ferramentas\node\node.exe google\teste\simular.js
 */
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");

/* ---------- planilha simulada (imita o Sheets: texto que parece número vira número, apóstrofo força texto) ---------- */
function cel(v) {
  if (typeof v !== "string") return v;
  if (v.startsWith("'")) return v.slice(1);
  if (/^-?\d+(\.\d+)?(e\d+)?$/i.test(v)) return Number(v); // o Sheets converteria
  return v;
}
function Sheet(name) {
  const d = []; let hidden = false;
  const chain = new Proxy({}, { get: () => () => chain });
  return {
    name, d,
    getName: () => name,
    appendRow: (row) => d.push(row.map(cel)),
    getDataRange: () => ({ getValues: () => d.map((r) => r.slice()) }),
    getRange: (r, c, nr = 1, nc = 1) => ({
      setValues: (vals) => { for (let i = 0; i < nr; i++) { d[r - 1 + i] = d[r - 1 + i] || []; for (let j = 0; j < nc; j++) d[r - 1 + i][c - 1 + j] = cel(vals[i][j]); } return chain; },
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (d[r - 1 + i] || [])[c - 1 + j] ?? "")),
      setNumberFormat: () => chain, setFontWeight: () => chain,
    }),
    setFrozenRows: () => {}, hideSheet: () => { hidden = true; }, isHidden: () => hidden,
  };
}
const files = {};
function Spreadsheet(name) {
  const id = "ss" + Object.keys(files).length; const sheets = [Sheet("Página1")];
  const ss = { id, name, sheets, getId: () => id, getSheets: () => sheets,
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = Sheet(n); sheets.push(s); return s; },
    deleteSheet: (s) => sheets.splice(sheets.indexOf(s), 1) };
  files[id] = ss; return ss;
}
function Folder(name) {
  const kids = [];
  const f = { name, kids, getId: () => "f-" + name, createFolder: (n) => { const k = Folder(n); kids.push(k); return k; },
    getFoldersByName: (n) => { const a = kids.filter((k) => k.name === n); return { hasNext: () => a.length > 0, next: () => a.shift() }; } };
  return f;
}
const root = Folder("Meu Drive"); const folders = {};
const mails = []; const props = {}; let clock = Date.parse("2026-12-15T12:00:00Z");
const DONO = "dona@amizo.test";

const G = {
  console,
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  DriveApp: {
    createFolder: (n) => { const f = root.createFolder(n); folders[f.getId()] = f; return f; },
    getFolderById: (id) => folders[id], getFoldersByName: (n) => root.getFoldersByName(n),
    getFileById: (id) => ({ moveTo: () => {} }),
  },
  SpreadsheetApp: { create: (n) => Spreadsheet(n), openById: (id) => files[id] },
  MailApp: { sendEmail: (m) => mails.push(m) },
  LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  Session: { getEffectiveUser: () => ({ getEmail: () => DONO }) },
  ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ setMimeType: () => ({ text: t }) }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
    computeDigest: (alg, txt) => [...crypto.createHash("sha256").update(txt, "utf8").digest()].map((b) => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(),
  },
  Date: class extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } },
};
const ctx = vm.createContext(G);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "COLAR_NO_APPS_SCRIPT.gs"), "utf8"), ctx);

/* ---------- ajudantes ---------- */
const call = (acao, dados = {}) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ acao, ...dados }) } }).text);
const ultimoCodigo = (email) => { const m = mails.filter((x) => x.to === email).pop(); return m && m.htmlBody.match(/>(\d{6})</)[1]; };
let ok = 0, falhas = 0;
function check(nome, cond, extra) { if (cond) ok++; else { falhas++; console.log("  ✗ " + nome, extra !== undefined ? JSON.stringify(extra) : ""); } }
const db = (aba) => files[props.PLANILHA_ID].getSheetByName(aba).d;
function entrarNova(email, nome, zap, pin) {
  call("pedirCodigo", { email });
  const v = call("verificarCodigo", { email, codigo: ultimoCodigo(email) });
  const c = call("cadastrar", { ticket: v.ticket, nome, whatsapp: zap });
  return call("criarPin", { ticket: c.ticket, pin });
}

/* ---------- testes ---------- */
console.log("Instalação");
check("instala", /Pronto/.test(ctx.instalar()));
check("reinstalar não duplica", /Pronto/.test(ctx.instalar()) && root.kids.length === 1 && root.kids[0].kids.length === 5);
const ss = files[props.PLANILHA_ID];
check("abas criadas", ["Pessoas", "Historico", "Ajustes", "sys_codigos", "sys_tickets", "sys_sessoes", "sys_avisos"].every((n) => ss.getSheetByName(n)));
check("abas sys escondidas", ss.getSheetByName("sys_sessoes").isHidden() && !ss.getSheetByName("Pessoas").isHidden());
check("aba padrão removida", !ss.getSheetByName("Página1"));
check("ajustes não duplicam", db("Ajustes").filter((l) => l[0] === "admins").length === 1);

console.log("Primeiro acesso (cliente)");
const cli = "Cliente@Exemplo.com ";
let r = call("pedirCodigo", { email: cli });
check("pede código", r.ok && r.novo === true, r);
check("código chega por e-mail", /^\d{6}$/.test(ultimoCodigo("cliente@exemplo.com")));
check("código não fica salvo em texto", !JSON.stringify(db("sys_codigos")).includes(ultimoCodigo("cliente@exemplo.com")));
r = call("verificarCodigo", { email: cli, codigo: "000000" === ultimoCodigo("cliente@exemplo.com") ? "111111" : "000000" });
check("código errado recusado", !r.ok && /errado/.test(r.erro), r);
r = call("verificarCodigo", { email: cli, codigo: ultimoCodigo("cliente@exemplo.com") });
check("código certo → cadastro", r.ok && r.etapa === "cadastro" && r.ticket, r);
const tkCad = r.ticket;
check("código só vale 1 vez", !call("verificarCodigo", { email: cli, codigo: ultimoCodigo("cliente@exemplo.com") }).ok);
check("cadastro exige nome", !call("cadastrar", { ticket: tkCad, nome: "A", whatsapp: "62999999999" }).ok);
check("cadastro exige WhatsApp", !call("cadastrar", { ticket: tkCad, nome: "Mariana", whatsapp: "123" }).ok);
r = call("cadastrar", { ticket: tkCad, nome: "=HYPERLINK(\"x\")", whatsapp: "(62) 09999-0000" });
check("cadastra → PIN", r.ok && r.etapa === "pin", r);
const pess = db("Pessoas").find((l) => l[2] === "cliente@exemplo.com");
check("fórmula vira texto", pess[1] === "=HYPERLINK(\"x\")" && typeof pess[1] === "string");
check("WhatsApp mantém o zero", pess[3] === "62099990000", pess[3]);
check("papel cliente", pess[4] === "cliente");
check("equipe avisada do cadastro", mails.some((m) => m.to === DONO && /Novo cadastro/.test(m.subject)));
const tkPin = r.ticket;
check("PIN 1234 recusado", !call("criarPin", { ticket: tkPin, pin: "1234" }).ok);
check("PIN 0000 recusado", !call("criarPin", { ticket: tkPin, pin: "0000" }).ok);
check("PIN com letra recusado", !call("criarPin", { ticket: tkPin, pin: "12a4" }).ok);
r = call("criarPin", { ticket: tkPin, pin: "4826" });
check("PIN bom → sessão", r.ok && r.etapa === "pronto" && r.token && r.token.length === 64, r);
const tokCli = r.token;
check("PIN não fica em texto", !JSON.stringify(db("Pessoas")).includes("4826"));
check("token não fica em texto", !JSON.stringify(db("sys_sessoes")).includes(tokCli));
check("ticket de PIN usa 1 vez", !call("criarPin", { ticket: tkPin, pin: "5937" }).ok);
r = call("eu", { token: tokCli });
check("eu", r.ok && r.pessoa.papel === "cliente" && !r.precisaPin && !("pin_hash" in r.pessoa), r);
check("cliente não vê painel", !call("pessoas", { token: tokCli }).ok);
check("cliente não vê avisos", !call("avisos", { token: tokCli }).ok);

console.log("PIN depois de 8 horas");
clock += 9 * 3600e3;
r = call("eu", { token: tokCli });
check("pede PIN", r.ok && r.precisaPin === true, r);
check("ação bloqueada sem PIN", call("avisos", { token: tokCli }).precisaPin === true);
r = call("desbloquear", { token: tokCli, pin: "9999" });
check("PIN errado avisa", !r.ok && /Restam 4/.test(r.erro), r);
r = call("desbloquear", { token: tokCli, pin: "4826" });
check("PIN certo desbloqueia", r.ok, r);
check("erros zeram", db("Pessoas").find((l) => l[2] === "cliente@exemplo.com")[8] === 0 || db("Pessoas").find((l) => l[2] === "cliente@exemplo.com")[8] === "0");

console.log("5 PINs errados");
clock += 9 * 3600e3;
for (let i = 0; i < 4; i++) call("desbloquear", { token: tokCli, pin: "9999" });
r = call("desbloquear", { token: tokCli, pin: "9999" });
check("5º erro derruba", !r.ok && r.sair === true, r);
check("sessão morta", call("eu", { token: tokCli }).sair === true);

console.log("Novo aparelho e esqueci o PIN");
call("pedirCodigo", { email: cli });
r = call("verificarCodigo", { email: cli, codigo: ultimoCodigo("cliente@exemplo.com") });
check("quem já tem PIN entra direto", r.ok && r.etapa === "pronto" && r.token, r);
call("pedirCodigo", { email: cli, motivo: "esqueci" });
r = call("verificarCodigo", { email: cli, codigo: ultimoCodigo("cliente@exemplo.com") });
check("esqueci → PIN novo", r.ok && r.etapa === "pin", r);
const avisosAntes = mails.length;
r = call("criarPin", { ticket: r.ticket, pin: "7391" });
check("PIN novo funciona", r.ok && r.token);
check("equipe avisada do PIN novo", mails.slice(avisosAntes).some((m) => /PIN trocado/.test(m.subject)));

console.log("Limites");
for (let i = 0; i < 5; i++) call("pedirCodigo", { email: "limite@exemplo.com" });
check("6º código na hora é recusado", !call("pedirCodigo", { email: "limite@exemplo.com" }).ok);
clock += 61 * 60e3;
check("depois de 1 hora libera", call("pedirCodigo", { email: "limite@exemplo.com" }).ok);
call("pedirCodigo", { email: "tent@exemplo.com" });
for (let i = 0; i < 5; i++) call("verificarCodigo", { email: "tent@exemplo.com", codigo: "000001" });
check("6ª tentativa bloqueada mesmo certa", !call("verificarCodigo", { email: "tent@exemplo.com", codigo: ultimoCodigo("tent@exemplo.com") }).ok);
call("pedirCodigo", { email: "venc@exemplo.com" }); clock += 11 * 60e3;
check("código vence em 10 min", /venceu/.test(call("verificarCodigo", { email: "venc@exemplo.com", codigo: ultimoCodigo("venc@exemplo.com") }).erro || ""));
check("e-mail inválido", !call("pedirCodigo", { email: "sem-arroba" }).ok);
check("ação desconhecida", !call("apagarTudo", {}).ok);
check("token falso", call("pessoas", { token: "x".repeat(64) }).sair === true);

console.log("Sessão de 3 dias");
r = entrarNova("tres@exemplo.com", "Três Dias", "62988887777", "5820");
const tok3 = r.token; clock += 3 * 86400e3 + 1000;
check("expira em 3 dias", call("eu", { token: tok3 }).sair === true);

console.log("Equipe e administração");
r = entrarNova(DONO, "Alanna", "62999990000", "3141");
check("dona do script é admin", r.ok && r.pessoa.papel === "admin", r);
const tokAdm = r.token;
const linhaAj = db("Ajustes").findIndex((l) => l[0] === "equipe");
db("Ajustes")[linhaAj][1] = "alan@amizo.test";
r = entrarNova("alan@amizo.test", "Alan", "62999991111", "2719");
check("e-mail da linha equipe vira equipe", r.pessoa && r.pessoa.papel === "equipe", r);
const tokEq = r.token;
check("equipe vê avisos", call("avisos", { token: tokEq }).ok);
check("equipe não mexe em pessoas", !call("pessoas", { token: tokEq }).ok);
r = call("pessoas", { token: tokAdm });
check("admin lista pessoas sem PIN", r.ok && r.pessoas.length >= 4 && r.pessoas.every((p) => !("pin_hash" in p)), r.pessoas && r.pessoas.length);
const alvo = r.pessoas.find((p) => p.email === "cliente@exemplo.com");
check("admin bloqueia", call("alterarPessoa", { token: tokAdm, id: alvo.id, situacao: "bloqueada" }).ok);
check("bloqueada não pede código", !call("pedirCodigo", { email: cli }).ok);
const eu = r.pessoas.find((p) => p.email === DONO);
check("admin não tira o próprio acesso", !call("alterarPessoa", { token: tokAdm, id: eu.id, papel: "cliente" }).ok);
check("histórico registra", db("Historico").length > 5);
db("Ajustes")[linhaAj][1] = "alan@amizo.test, eq2@amizo.test";
const r2 = entrarNova("eq2@amizo.test", "Equipe Dois", "62999992222", "4719"), tokEq2 = r2.token;
check("lista com vírgula e espaço vira equipe", r2.pessoa.papel === "equipe", r2);
const tokCli2 = entrarNova("cli2@exemplo.com", "Cliente Dois", "62999993333", "5291").token;
check("sair encerra", call("sair", { token: tokEq }).ok && call("eu", { token: tokEq }).sair === true);

console.log("Cadastro como equipe (aguarda liberação)");
call("pedirCodigo", { email: "nova.equipe@exemplo.com" });
r = call("verificarCodigo", { email: "nova.equipe@exemplo.com", codigo: ultimoCodigo("nova.equipe@exemplo.com") });
r = call("cadastrar", { ticket: r.ticket, nome: "Nova Equipe", whatsapp: "62977776666", tipo: "equipe" });
check("equipe pede PIN", r.ok && r.etapa === "pin", r);
r = call("criarPin", { ticket: r.ticket, pin: "8264" });
check("equipe fica aguardando, sem sessão", r.ok && r.etapa === "aguardando" && !r.token, r);
check("admin avisado do pedido", mails.some((m) => /Pedido de acesso/.test(m.subject)));
call("pedirCodigo", { email: "nova.equipe@exemplo.com" });
r = call("verificarCodigo", { email: "nova.equipe@exemplo.com", codigo: ultimoCodigo("nova.equipe@exemplo.com") });
check("aguardando não entra", r.ok && r.etapa === "aguardando" && !r.token, r);
r = call("painel", { token: tokAdm });
check("painel conta aguardando", r.ok && r.numeros.aguardando === 1 && r.podeGerenciar === true, r);
const ne = call("pessoas", { token: tokAdm }).pessoas.find((p) => p.email === "nova.equipe@exemplo.com");
check("admin libera", call("alterarPessoa", { token: tokAdm, id: ne.id, situacao: "ativa" }).ok);
check("liberada recebe e-mail", mails.some((m) => m.to === "nova.equipe@exemplo.com" && /liberado/.test(m.subject)));
call("pedirCodigo", { email: "nova.equipe@exemplo.com" });
r = call("verificarCodigo", { email: "nova.equipe@exemplo.com", codigo: ultimoCodigo("nova.equipe@exemplo.com") });
check("liberada entra", r.ok && r.etapa === "pronto" && r.pessoa.papel === "equipe", r);
check("equipe vê painel sem gerenciar", call("painel", { token: r.token }).podeGerenciar === false);
check("cliente não vê painel", !call("painel", { token: tokCli2 }).ok);

console.log("Admin cadastra pessoas");
check("admin cadastra cliente", call("criarPessoa", { token: tokAdm, nome: "Cliente Convidada", email: "convite@exemplo.com", whatsapp: "", papel: "cliente" }).ok);
check("convite por e-mail", mails.some((m) => m.to === "convite@exemplo.com" && /cliente/.test(m.subject)));
check("não duplica e-mail", !call("criarPessoa", { token: tokAdm, nome: "X", email: "convite@exemplo.com", papel: "cliente" }).ok);
check("equipe não cadastra", !call("criarPessoa", { token: tokEq2, nome: "Y Y", email: "y@exemplo.com", papel: "admin" }).ok);
call("pedirCodigo", { email: "convite@exemplo.com" });
r = call("verificarCodigo", { email: "convite@exemplo.com", codigo: ultimoCodigo("convite@exemplo.com") });
check("convidada cria PIN no 1º acesso", r.ok && r.etapa === "pin", r);
r = call("criarPin", { ticket: r.ticket, pin: "6152" });
check("convidada entra como cliente", r.ok && r.pessoa.papel === "cliente", r);
check("admin cadastra equipe", call("criarPessoa", { token: tokAdm, nome: "Equipe Convidada", email: "eqc@exemplo.com", papel: "equipe" }).ok
  && call("pessoas", { token: tokAdm }).pessoas.find((p) => p.email === "eqc@exemplo.com").papel === "equipe");

console.log("Pix");
check("sem chave avisa", /ainda não foi cadastrada/.test(call("pix", { token: tokAdm }).erro || ""));
const aj = (k, v) => { db("Ajustes").find((l) => l[0] === k)[1] = v; };
aj("pix_alanna_chave", "chave-teste-alanna"); aj("pix_alanna_titular", "Titular A"); aj("pix_alanna_banco", "Banco A");
aj("pix_alan_chave", "chave-teste-alan"); aj("pix_alan_titular", "Titular B"); aj("pix_alan_banco", "Banco B");
r = call("pix", { token: tokCli2 });
check("cliente recebe só a chave atual", r.ok && r.pix.chave === "chave-teste-alanna" && !r.contas, r);
aj("pix_recebedor", "alan");
check("troca de recebedor", call("pix", { token: tokCli2 }).pix.chave === "chave-teste-alan");
r = call("pix", { token: tokAdm });
check("equipe vê as duas contas", r.ok && r.contas.length === 2, r);
check("sem login não vê Pix", call("pix", {}).sair === true);

console.log(`\n${ok} certos, ${falhas} errados`);
process.exit(falhas ? 1 : 0);
