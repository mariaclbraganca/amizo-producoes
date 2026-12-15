/**
 * Testa o servidor (COLAR_NO_APPS_SCRIPT.gs) sem o Google: simula planilha, Drive, e-mail,
 * propriedades, cadeado e criptografia, e roda os fluxos de login de ponta a ponta.
 * Rodar:  ferramentas\node\node.exe google\teste\simular.js
 */
const fs = require("fs"), path = require("path"), vm = require("vm"), crypto = require("crypto");

/* ---------- planilha simulada (imita o Sheets: texto que parece número vira número, apóstrofo força texto) ---------- */
// As abas do sistema têm formato TEXTO (@): nelas a planilha guarda o apóstrofo literalmente.
function cel(v) {
  if (typeof v !== "string") return v;
  if (v.startsWith("'")) return v;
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
    getRange: (r, c, nr = 1, nc = 1) => typeof r === "string" ? chain : ({
      setValues: (vals) => { for (let i = 0; i < nr; i++) { d[r - 1 + i] = d[r - 1 + i] || []; for (let j = 0; j < nc; j++) d[r - 1 + i][c - 1 + j] = cel(vals[i][j]); } return chain; },
      getValues: () => Array.from({ length: nr }, (_, i) => Array.from({ length: nc }, (_, j) => (d[r - 1 + i] || [])[c - 1 + j] ?? "")),
      setNumberFormat: () => chain, setFontWeight: () => chain, setFontSize: () => chain, setValue: () => chain, setFormula: () => chain,
    }),
    setFrozenRows: () => {}, setColumnWidth: () => {}, hideSheet: () => { hidden = true; }, isHidden: () => hidden,
  };
}
const files = {};
function Spreadsheet(name) {
  const id = "ss" + Object.keys(files).length; const sheets = [Sheet("Página1")];
  const ss = { id, name, sheets, getId: () => id, getSheets: () => sheets,
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n, i) => { const s = Sheet(n); i === 0 ? sheets.unshift(s) : sheets.push(s); return s; },
    deleteSheet: (s) => sheets.splice(sheets.indexOf(s), 1) };
  files[id] = ss; return ss;
}
function Folder(name) {
  const kids = [];
  const f = { name, kids, arquivos: [], getId: () => "f-" + name, createFolder: (n) => { const k = Folder(n); kids.push(k); folders[k.getId()] = k; return k; },
    createFile: (blob) => { f.arquivos.push(blob); arquivosDrive[blob.nome] = blob; return { getUrl: () => "https://drive.google.com/file/d/" + blob.nome, getId: () => blob.nome, setSharing: (a, p) => { blob.compartilhado = a + ":" + p; } }; },
    getFoldersByName: (n) => { const a = kids.filter((k) => k.name === n); return { hasNext: () => a.length > 0, next: () => a.shift() }; } };
  return f;
}
const folders = {}; const arquivosDrive = {}; const root = Folder("Meu Drive");
const mails = []; const props = {}; const cacheMem = {}; const pushes = []; let clock = Date.parse("2026-12-15T12:00:00Z");
const DONO = "dona@amizo.test";

const G = {
  console,
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => props[k] ?? null, setProperty: (k, v) => { props[k] = v; } }) },
  DriveApp: {
    createFolder: (n) => { const f = root.createFolder(n); folders[f.getId()] = f; return f; },
    getFolderById: (id) => folders[id], getFoldersByName: (n) => root.getFoldersByName(n),
    getFileById: (id) => ({ moveTo: () => {}, getBlob: () => ({ getBytes: () => arquivosDrive[id] ? arquivosDrive[id].bytes : [] }) }),
    Access: { ANYONE_WITH_LINK: "ANYONE_WITH_LINK" }, Permission: { VIEW: "VIEW" },
  },
  SpreadsheetApp: { create: (n) => Spreadsheet(n), openById: (id) => files[id] },
  MailApp: { sendEmail: (m) => mails.push(m) },
  LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
  Session: { getEffectiveUser: () => ({ getEmail: () => DONO }) },
  SEGREDOS: { PUSH_URL: "https://carteiro.test/api/push", PUSH_TOKEN: "tk" },
  UrlFetchApp: { fetch: (url, o) => { const b = JSON.parse(o.payload); pushes.push({ url, o, b }); return { getContentText: () => JSON.stringify({ ok: true, resultados: b.subs.map((x) => ({ endpoint: x.endpoint, status: x.endpoint.includes("velho") ? 410 : 201 })) }) }; } },
  CacheService: { getScriptCache: () => ({ get: (k) => cacheMem[k] ?? null, put: (k, v) => { cacheMem[k] = v; }, remove: (k) => { delete cacheMem[k]; } }) },
  ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t) => ({ setMimeType: () => ({ text: t }) }) },
  Utilities: {
    DigestAlgorithm: { SHA_256: "sha256" }, Charset: { UTF_8: "utf8" },
    computeDigest: (alg, txt) => [...crypto.createHash("sha256").update(txt, "utf8").digest()].map((b) => (b > 127 ? b - 256 : b)),
    getUuid: () => crypto.randomUUID(),
    formatDate: (d) => new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 10),
    base64Decode: (b) => [...Buffer.from(b, "base64")],
    base64Encode: (bytes) => Buffer.from(bytes).toString("base64"),
    newBlob: (bytes, tipo, nome) => ({ bytes, tipo, nome }),
  },
  Date: class extends Date { constructor(...a) { super(...(a.length ? a : [clock])); } static now() { return clock; } },
};
const ctx = vm.createContext(G);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "PortfolioInicial.gs"), "utf8"), ctx);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "COLAR_NO_APPS_SCRIPT.gs"), "utf8"), ctx);

/* ---------- ajudantes ---------- */
const call = (acao, dados = {}) => JSON.parse(ctx.doPost({ postData: { contents: JSON.stringify({ acao, ...dados }) } }).text);
const ultimoCodigo = (email) => { const m = mails.filter((x) => x.to === email).pop(); return m && m.htmlBody.match(/>(\d{6})</)[1]; };
let ok = 0, falhas = 0;
const r2 = (v) => Math.round(v * 100) / 100;
function check(nome, cond, extra) { if (cond) ok++; else { falhas++; console.log("  ✗ " + nome, extra !== undefined ? JSON.stringify(extra) : ""); } }
const sem = (x) => (typeof x === "string" ? x.replace(/^'/, "") : x);
const db = (aba) => files[props.PLANILHA_ID].getSheetByName(aba).d.map((l) => new Proxy(l, { get: (t, k) => (/^\d+$/.test(k) ? sem(t[k]) : t[k]) }));
function entrarNova(email, nome, zap, pin) {
  call("pedirCodigo", { email });
  const v = call("verificarCodigo", { email, codigo: ultimoCodigo(email) });
  // contas de equipe extras (testes): entram no perfil Aruã, que tem um PIN só
  if (v.etapa === "perfil") return call("entrarPerfil", { ticket: v.ticket, perfil: "Aruã", pin: "2719" });
  const c = call("cadastrar", { ticket: v.ticket, nome, whatsapp: zap });
  return call("criarPin", { ticket: c.ticket, pin });
}

/* ---------- testes ---------- */
console.log("Instalação");
check("1ª visita ao link instala sozinho", /Pronto/.test(JSON.parse(ctx.doGet().text).instalado || ""));
check("2ª visita só responde", JSON.parse(ctx.doGet().text).servico === "Amizo Produções");
check("instala", /Pronto/.test(ctx.instalar()));
check("reinstalar não duplica", /Pronto/.test(ctx.instalar()) && root.kids.length === 1 && root.kids[0].kids.length === 6 && files[props.PLANILHA_ID].getSheetByName("Portfolio").d.length === 130);
const ss = files[props.PLANILHA_ID];
check("abas criadas", ["Pessoas", "Historico", "Ajustes", "sys_codigos", "sys_tickets", "sys_sessoes", "sys_avisos"].every((n) => ss.getSheetByName(n)));
check("abas sys escondidas", ss.getSheetByName("sys_sessoes").isHidden() && !ss.getSheetByName("Pessoas").isHidden());
check("aba padrão removida", !ss.getSheetByName("Página1"));
check("ajustes não duplicam", db("Ajustes").filter((l) => l[0] === "admins").length === 1);

console.log("Planilha antiga se completa sozinha");
{ const ssx = files[props.PLANILHA_ID]; ssx.deleteSheet(ssx.getSheetByName("Perfis"));
  const aj0 = ssx.getSheetByName("Ajustes").d; aj0.splice(aj0.findIndex((l) => String(l[0]).replace(/^'/, "") === "perfis_equipe"), 1);
  props.ESQUEMA = "2";
  call("precos", {});
  check("aba Perfis recriada", !!ssx.getSheetByName("Perfis"));
  check("linha perfis_equipe recriada", ssx.getSheetByName("Ajustes").d.some((l) => String(l[0]).replace(/^'/, "") === "perfis_equipe"));
  check("estrutura marcada como atual", props.ESQUEMA === "8"); }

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
call("pedirCodigo", { email: DONO });
r = call("verificarCodigo", { email: DONO, codigo: ultimoCodigo(DONO) });
check("conta oficial pede o perfil", r.ok && r.etapa === "perfil" && r.perfis.map((p) => p.nome).join() === "Alanna,Alan,Aruã" && !r.perfis[0].temPin, r);
const tkPerf = r.ticket;
check("perfil inexistente recusado", !call("entrarPerfil", { ticket: tkPerf, perfil: "Fulano", pin: "3141" }).ok);
check("PIN fácil recusado no perfil", !call("entrarPerfil", { ticket: tkPerf, perfil: "Alanna", pin: "1234" }).ok);
r = call("entrarPerfil", { ticket: tkPerf, perfil: "alanna", pin: "3141" });
check("dona do script é admin, como Alanna", r.ok && r.pessoa.papel === "admin" && r.pessoa.nome === "Alanna" && r.pessoa.perfil === "Alanna", r);
const tokAdm = r.token;
check("ticket de perfil usa 1 vez", !call("entrarPerfil", { ticket: tkPerf, perfil: "Alan", pin: "5823" }).ok);
call("pedirCodigo", { email: DONO });
r = call("verificarCodigo", { email: DONO, codigo: ultimoCodigo(DONO) });
r = call("entrarPerfil", { ticket: r.ticket, perfil: "Alan", pin: "5823" });
check("Alan cria o PIN dele na mesma conta", r.ok && r.pessoa.nome === "Alan", r);
const tokAlan = r.token;
call("pedirCodigo", { email: DONO });
r = call("verificarCodigo", { email: DONO, codigo: ultimoCodigo(DONO) });
check("Alan já tem PIN", r.perfis.find((p) => p.nome === "Alan").temPin === true);
check("PIN da Alanna não entra como Alan", /PIN errado/.test(call("entrarPerfil", { ticket: r.ticket, perfil: "Alan", pin: "3141" }).erro || ""));
r = call("entrarPerfil", { ticket: r.ticket, perfil: "Alan", pin: "5823" });
check("Alan entra com o PIN dele", r.ok && r.pessoa.nome === "Alan");
check("eu mostra os perfis", call("eu", { token: tokAdm }).perfis.length === 3);
check("trocar para Aruã sem PIN criado avisa", /ainda não criou/.test(call("trocarPerfil", { token: tokAdm, perfil: "Aruã", pin: "1111" }).erro || ""));
check("trocar com PIN errado", !call("trocarPerfil", { token: tokAlan, perfil: "Alanna", pin: "9999" }).ok);
r = call("trocarPerfil", { token: tokAlan, perfil: "Alanna", pin: "3141" });
check("trocar de perfil", r.ok && r.pessoa.nome === "Alanna" && call("eu", { token: tokAlan }).pessoa.nome === "Alanna");
call("trocarPerfil", { token: tokAlan, perfil: "Alan", pin: "5823" });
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
const rEq2 = entrarNova("eq2@amizo.test", "Equipe Dois", "62999992222", "4719"), tokEq2 = rEq2.token;
check("lista com vírgula e espaço vira equipe", rEq2.pessoa.papel === "equipe", rEq2);
let tokCli2 = entrarNova("cli2@exemplo.com", "Cliente Dois", "62999993333", "5291").token;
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
check("liberada escolhe o perfil", r.ok && r.etapa === "perfil", r);
r = call("entrarPerfil", { ticket: r.ticket, perfil: "Aruã", pin: "2719" });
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

console.log("Preços editáveis");
r = call("precos", {});
check("preços públicos", r.ok && r.precos.foto_1h === 220 && r.precos.gasolina_litro === 6.89, r.precos);
check("cliente não muda preço", !call("salvarPrecos", { token: tokCli2, valores: { foto_1h: "1" } }).ok);
check("valor inválido recusado", !call("salvarPrecos", { token: tokAdm, valores: { foto_1h: "abc" } }).ok);
r = call("salvarPrecos", { token: tokAdm, valores: { foto_1h: "250", gasolina_litro: "6,50", cupons: "parceira10=10, estudio15=15" } });
check("admin muda preços", r.ok && r.precos.foto_1h === 250 && r.precos.gasolina_litro === 6.5 && r.precos.cupons === "PARCEIRA10=10,ESTUDIO15=15", r);
check("histórico de preço", db("Historico").some((l) => l[2] === "mudou preços"));
call("salvarPrecos", { token: tokAdm, valores: { foto_1h: "220", gasolina_litro: "6.89" } });

console.log("Ensaio, Pix alternado e comprovante");
const aj = (k, v) => { const l = db("Ajustes").find((x) => x[0] === k); l[1] = v; };
r = call("pix", { token: tokAdm });
check("Pix das duas contas vindo dos segredos/ajustes", r.ok && r.contas.length === 2, r);
aj("pix_alanna_chave", "chave-A"); aj("pix_alan_chave", "chave-B");
const pedido = { tipo: "posicionamento", entrega: "foto", horas: 2, km: 6, videoExtra: false, data: "2027-01-14", hora: "17:00" };
r = call("criarEnsaio", { token: tokCli2, ...pedido, total: 1 });
check("servidor recalcula o preço (ignora total do cliente)", r.ok && r.ensaio.total === 429.19, r.ensaio && r.ensaio.total);
check("1º ensaio vai para Alanna", r.pix.quem === "alanna" && r.pix.chave === "chave-A", r.pix);
check("sinal e restante", r.sinal === 214.6 && r.restante === 214.59, [r.sinal, r.restante]);
const e1 = r.ensaio.id;
r = call("criarEnsaio", { token: tokCli2, tipo: "evento", horas: 1, km: 0 });
check("2º ensaio vai para Alan", r.ok && r.pix.quem === "alan", r.pix);
check("evento respeita mínimo de 2 h", r.ensaio.horas === 2 && r.ensaio.total === 660, r.ensaio);
check("cupom errado recusado", !call("criarEnsaio", { token: tokCli2, ...pedido, cupom: "NAOEXISTE" }).ok);
r = call("criarEnsaio", { token: tokCli2, ...pedido, cupom: "estudio15" });
check("cupom aplica desconto", r.ok && r.ensaio.desconto === 64.38, r.ensaio);
check("3º volta para Alanna", r.pix.quem === "alanna");
r = call("meusEnsaios", { token: tokCli2 });
check("cliente vê os ensaios com Pix certo", r.ok && r.ensaios.length === 3 && r.ensaios.find((x) => x.id === e1).pix.chave === "chave-A", r);
check("outra cliente não vê", call("meusEnsaios", { token: tokAdm }).ensaios.length === 0);
const img = Buffer.from("comprovante").toString("base64");
check("arquivo inválido recusado", !call("enviarComprovante", { token: tokCli2, ensaio_id: e1, parcela: "sinal", arquivo: { tipo: "text/html", base64: img } }).ok);
check("ensaio de outra pessoa recusado", !call("enviarComprovante", { token: entrarNova("intrusa@exemplo.com", "Intrusa", "62911112222", "6730").token, ensaio_id: e1, parcela: "sinal", arquivo: { tipo: "image/jpeg", base64: img } }).ok);
r = call("enviarComprovante", { token: tokCli2, ensaio_id: e1, parcela: "sinal", arquivo: { tipo: "image/jpeg", base64: img } });
check("comprovante enviado", r.ok, r);
check("arquivo salvo em Comprovantes", root.kids[0].kids.find((k) => k.name === "Comprovantes").arquivos.length === 1);
check("aviso de Pix para a equipe", mails.some((m) => /Comprovante de Pix/.test(m.subject)));
r = call("painel", { token: tokAdm });
check("painel conta Pix para conferir", r.numeros.pix === 1, r.numeros);
r = call("comprovantes", { token: tokEq2 });
check("equipe vê comprovantes", r.ok && r.comprovantes.length === 1 && r.comprovantes[0].valor === 214.6, r);
const comp = r.comprovantes[0].id;
check("cliente não aprova", !call("decidirComprovante", { token: tokCli2, id: comp, aprovar: true }).ok);
r = call("decidirComprovante", { token: tokEq2, id: comp, aprovar: true });
check("equipe aprova", r.ok, r);
check("não aprova duas vezes", !call("decidirComprovante", { token: tokAdm, id: comp, aprovar: true }).ok);
r = call("meusEnsaios", { token: tokCli2 });
const en1 = r.ensaios.find((x) => x.id === e1);
check("ensaio reservado após o sinal", en1.situacao === "reservado" && en1.pago === 214.6, en1);
check("cliente recebe e-mail de confirmação", mails.some((m) => m.to === "cli2@exemplo.com" && /confirmado/.test(m.subject)));
call("enviarComprovante", { token: tokCli2, ensaio_id: e1, parcela: "restante", arquivo: { tipo: "application/pdf", base64: img } });
const comp2 = call("comprovantes", { token: tokAdm }).comprovantes[0].id;
r = call("decidirComprovante", { token: tokAdm, id: comp2, aprovar: false, motivo: "valor diferente" });
check("recusa volta para previsto", r.ok && call("meusEnsaios", { token: tokCli2 }).ensaios.find((x) => x.id === e1).parcelas.find((p) => p.parcela === "restante").situacao === "previsto");
check("cliente avisada da recusa", mails.some((m) => m.to === "cli2@exemplo.com" && /não confirmado/.test(m.subject) && /valor diferente/.test(m.htmlBody)));
call("enviarComprovante", { token: tokCli2, ensaio_id: e1, parcela: "restante", arquivo: { tipo: "image/png", base64: img } });
call("decidirComprovante", { token: tokAdm, id: call("comprovantes", { token: tokAdm }).comprovantes[0].id, aprovar: true });
check("quitado com as duas parcelas", call("meusEnsaios", { token: tokCli2 }).ensaios.find((x) => x.id === e1).situacao === "quitado");
r = call("enviarComprovante", { token: tokCli2, ensaio_id: e1, parcela: "extra", valor: 50, arquivo: { tipo: "image/jpeg", base64: img } });
check("Pix de fotos extras", r.ok && call("comprovantes", { token: tokAdm }).comprovantes[0].valor === 50);

console.log("Financeiro");
check("cliente não vê financeiro", !call("financeiro", { token: tokCli2 }).ok);
check("lançar investimento", call("lancar", { token: tokAdm, tipo: "investimento", valor: "1.200,00".replace(".", ""), descricao: "Lente 50mm", categoria: "Equipamento", conta: "amizo" }).ok);
check("lançar despesa", call("lancar", { token: tokAdm, tipo: "despesa", valor: 80, descricao: "Gasolina", conta: "amizo" }).ok);
check("lançar ganho previsto", call("lancar", { token: tokAdm, tipo: "ganho", situacao: "previsto", valor: 500, descricao: "Evento da escola", conta: "alan" }).ok);
check("equipe não lança", !call("lancar", { token: tokEq2, tipo: "despesa", valor: 10, descricao: "x y" }).ok);
check("valor inválido", !call("lancar", { token: tokAdm, tipo: "despesa", valor: "abc", descricao: "x y" }).ok);
r = call("financeiro", { token: tokEq2 });
check("ganhos do mês", r.ok && r.mesAtual.ganhos === 429.19, r.mesAtual);
check("investimentos e despesas", r.mesAtual.investimentos === 1200 && r.mesAtual.despesas === 80, r.mesAtual);
check("projeção = o que falta pagar", r.projecao === r2(660 + 364.81 + 500 + 50), r.projecao);
check("MEI por conta", r.mei.find((m) => m.conta === "alanna").total === 429.19 && r.mei.find((m) => m.conta === "alan").total === 0, r.mei);
const fin = files[props.FINANCEIRO_ID];
check("planilha do financeiro alimentada", fin.getSheetByName("Lançamentos").d.length >= 8 && typeof fin.getSheetByName("Lançamentos").d[1][6] === "number");
check("planilha tem Resumo", !!fin.getSheetByName("Resumo"));
const inv = r.lancamentos.find((l) => l.descricao === "Lente 50mm");
check("anular lançamento", call("anularLancamento", { token: tokAdm, id: inv.id }).ok && call("financeiro", { token: tokAdm }).mesAtual.investimentos === 0);
check("anulado continua na planilha", fin.getSheetByName("Lançamentos").d.some((l) => sem(l[5]) === "Lente 50mm" && sem(l[3]) === "anulado"));

console.log("Teto do MEI");
check("teto inválido", !call("salvarMei", { token: tokAdm, teto: "0", pct: 80 }).ok);
check("muda teto", call("salvarMei", { token: tokAdm, teto: "500", pct: 80 }).ok);
call("lancar", { token: tokAdm, tipo: "ganho", valor: 20, descricao: "Ajuste", conta: "alanna" });
check("alerta do MEI no app", call("avisos", { token: tokAdm }).avisos.some((a) => a.tipo === "mei" && /Alanna/.test(a.titulo)), call("avisos", { token: tokAdm }).avisos.slice(0, 3));
check("alerta por e-mail", mails.some((m) => /MEI/.test(m.subject)));
const nAlertas = call("avisos", { token: tokAdm }).avisos.filter((a) => a.tipo === "mei").length;
call("lancar", { token: tokAdm, tipo: "ganho", valor: 1, descricao: "Outro", conta: "alanna" });
check("não repete o alerta", call("avisos", { token: tokAdm }).avisos.filter((a) => a.tipo === "mei").length === nAlertas);
aj("ultimo_recebedor", "alanna"); // a vez seria do Alan, mas ele tem mais faturamento comprometido
r = call("criarEnsaio", { token: tokCli2, ...pedido });
check("perto do teto: Pix vai para quem tem folga", r.ok && r.pix.quem === "alanna", r.pix);
call("salvarMei", { token: tokAdm, teto: "81000", pct: 80 });
aj("ultimo_recebedor", "alanna");
check("longe do teto: alterna normal", call("criarEnsaio", { token: tokCli2, ...pedido }).pix.quem === "alan");

console.log("Quem fez o quê");
call("lancar", { token: tokAlan, tipo: "despesa", valor: 35, descricao: "Pilhas do flash", conta: "amizo" });
r = call("financeiro", { token: tokAdm }).lancamentos.find((l) => l.descricao === "Pilhas do flash");
check("lançamento registra quem lançou", r && r.por === "Alan", r);
check("histórico com o nome do perfil", db("Historico").some((l) => l[1] === "Alan" && /lançou/.test(l[2])));
r = call("criarEnsaio", { token: tokCli2, ...pedido });
call("enviarComprovante", { token: tokCli2, ensaio_id: r.ensaio.id, parcela: "sinal", arquivo: { tipo: "image/jpeg", base64: img } });
const cp = call("comprovantes", { token: tokAlan }).comprovantes[0].id;
call("decidirComprovante", { token: tokAlan, id: cp, aprovar: true });
check("Pix registra quem aprovou", call("financeiro", { token: tokAdm }).lancamentos.find((l) => l.id === cp).conferido === "Alan");
check("histórico: Alan aprovou Pix", db("Historico").some((l) => l[1] === "Alan" && l[2] === "aprovou Pix"));
db("Ajustes").find((l) => l[0] === "perfis_equipe")[1] = "Alanna, Aruã";
check("perfil tirado da lista perde a sessão", call("eu", { token: tokAlan }).sair === true);
db("Ajustes").find((l) => l[0] === "perfis_equipe")[1] = "Alanna, Alan, Aruã";

console.log("Entrar de novo só com o PIN");
check("e-mail novo: primeiro acesso por código", call("comoEntrar", { email: "nunca@exemplo.com" }).modo === "codigo");
check("cliente com PIN: entra com PIN", call("comoEntrar", { email: "cli2@exemplo.com" }).modo === "pin");
r = call("comoEntrar", { email: DONO });
check("conta oficial: pergunta quem é", r.modo === "equipe" && r.perfis.length === 3, r);
r = call("entrarComPin", { email: "cli2@exemplo.com", pin: "5291" });
check("cliente entra só com o PIN", r.ok && r.token && r.pessoa.papel === "cliente", r);
check("PIN errado da cliente", /Restam 4/.test(call("entrarComPin", { email: "cli2@exemplo.com", pin: "1111" }).erro || ""));
r = call("entrarComPin", { email: DONO, perfil: "Alanna", pin: "3141" });
check("Alanna entra só com o PIN", r.ok && r.pessoa.nome === "Alanna", r);
check("PIN da Alanna não abre o Alan", !call("entrarComPin", { email: DONO, perfil: "Alan", pin: "3141" }).ok);
check("e-mail sem conta pede código", call("entrarComPin", { email: "nunca@exemplo.com", pin: "1234" }).primeiroAcesso === true);
for (let i = 0; i < 4; i++) call("entrarComPin", { email: "cli2@exemplo.com", pin: "1111" });
r = call("entrarComPin", { email: "cli2@exemplo.com", pin: "5291" });
check("5 erros: só entra pelo código, mesmo com o PIN certo", !r.ok && r.porCodigo === true, r);
call("pedirCodigo", { email: "cli2@exemplo.com" });
r = call("verificarCodigo", { email: "cli2@exemplo.com", codigo: ultimoCodigo("cli2@exemplo.com") });
check("pelo código entra e desbloqueia", r.ok && r.token);
check("depois volta a entrar com PIN", call("entrarComPin", { email: "cli2@exemplo.com", pin: "5291" }).ok);
tokCli2 = call("entrarComPin", { email: "cli2@exemplo.com", pin: "5291" }).token;

console.log("Portfólio pelo painel");
r = call("portfolio", {});
check("portfólio inicial com 129 fotos", r.ok && r.fotos.length === 129, r.fotos && r.fotos.length);
check("abertura na ordem combinada, com o Dia dos Direitos Humanos", r.abertura.length === 10 && r.abertura[4].id === "amizo_eventos_seminario-01" && r.abertura[4].title === "Dia dos Direitos Humanos", r.abertura.map((x) => x.id));
check("nenhuma das aias com bandeira de partido", !r.fotos.some((x) => /aias-0[4-9]/.test(x.id)) );
check("4 vídeos iniciais", r.videos.length === 4 && r.videos[1].vertical === true);
check("cliente não gerencia portfólio", !call("adicionarFoto", { token: tokCli2, categoria: "moda", titulo: "x" }).ok);
const jpg = Buffer.from("jpeg").toString("base64");
r = call("adicionarFoto", { token: tokAlan, categoria: "moda", titulo: "Ensaio Júlia", tipo: "Editorial", w: 1333, h: 2000, full: { base64: jpg }, thumb: { base64: jpg }, destaque: true });
check("equipe adiciona foto pelo painel", r.ok, r);
const nova = r.id;
r = call("portfolio", {});
const nf = r.fotos.find((x) => x.id === nova);
check("foto nova aparece no site na hora", nf && /drive\.google\.com\/thumbnail\?id=/.test(nf.f) && nf.tall === true);
check("entra no fim da categoria", r.fotos.filter((x) => x.cat === "moda").pop().id === nova);
check("foto marcada aparece na abertura", r.abertura.some((x) => x.id === nova));
check("arquivo público no Drive", root.kids[0].kids.find((k) => k.name === "Portfólio").arquivos.every((a) => a.compartilhado === "ANYONE_WITH_LINK:VIEW"));
check("sem categoria recusado", !call("adicionarFoto", { token: tokAlan, categoria: "xx", titulo: "a", w: 1, h: 1, full: { base64: jpg }, thumb: { base64: jpg } }).ok);
check("ocultar foto", call("editarFoto", { token: tokAlan, id: nova, ativo: false }).ok && !call("portfolio", {}).fotos.some((x) => x.id === nova));
check("oculta continua na gestão", call("portfolioGestao", { token: tokAlan }).fotos.find((x) => x.id === nova).ativo === false);
call("editarFoto", { token: tokAlan, id: nova, ativo: true });
const antes = call("portfolio", {}).fotos.map((x) => x.id), k = antes.indexOf(nova);
call("editarFoto", { token: tokAlan, id: nova, mover: "cima" });
check("mover para cima troca a ordem", call("portfolio", {}).fotos.map((x) => x.id).indexOf(nova) === k - 1);
check("tirar da abertura", call("editarFoto", { token: tokAlan, id: nova, destaque: false }).ok && !call("portfolio", {}).abertura.some((x) => x.id === nova));
check("muda categoria", call("editarFoto", { token: tokAlan, id: nova, categoria: "eventos" }).ok && call("portfolio", {}).fotos.find((x) => x.id === nova).cat === "eventos");
r = call("adicionarVideo", { token: tokAlan, titulo: "Reels do pré-evento", url: "https://www.youtube.com/shorts/abcdefghijk", vertical: true });
check("vídeo por link do YouTube", r.ok && call("portfolio", {}).videos.some((v) => v.origem === "youtube" && v.ref === "abcdefghijk"), r);
check("link do Instagram", call("adicionarVideo", { token: tokAlan, titulo: "Reel", url: "https://www.instagram.com/reel/C1a2b3/" }).ok);
check("link inválido recusado", !call("adicionarVideo", { token: tokAlan, titulo: "x", url: "https://exemplo.com/v" }).ok);
r = call("adicionarVideo", { token: tokAlan, titulo: "Bastidores", arquivo: { tipo: "video/mp4", base64: Buffer.from("mp4").toString("base64") }, capa: { base64: jpg } });
check("vídeo por arquivo vai para o Drive", r.ok && call("portfolio", {}).videos.find((v) => v.id === r.id).origem === "drive");
check("ocultar vídeo", call("editarVideo", { token: tokAlan, id: r.id, ativo: false }).ok && !call("portfolio", {}).videos.some((v) => v.id === r.id));
check("histórico: quem adicionou", db("Historico").some((l) => l[1] === "Alan" && l[2] === "adicionou foto"));

console.log("Avisos no celular");
const sub = (e) => ({ endpoint: "https://fcm.googleapis.com/fcm/send/" + e, keys: { p256dh: "BPk", auth: "au" } });
check("inscrição inválida recusada", !call("salvarInscricao", { token: tokAdm, sub: { endpoint: "http://x" } }).ok);
check("equipe ativa avisos", call("salvarInscricao", { token: tokAdm, sub: sub("alanna") }).ok);
check("cliente ativa avisos", call("salvarInscricao", { token: tokCli2, sub: sub("cliente") }).ok);
check("aparelho velho", call("salvarInscricao", { token: tokAlan, sub: sub("velho") }).ok);
check("sem login não inscreve", call("salvarInscricao", { sub: sub("x") }).sair === true);
pushes.length = 0;
r = call("criarEnsaio", { token: tokCli2, ...pedido });
const p1 = pushes.pop();
check("orçamento fechado avisa a equipe no celular", p1 && p1.b.titulo === "Novo orçamento fechado" && p1.o.headers["x-push-token"] === "tk", p1 && p1.b);
check("aviso da equipe não vai para a cliente", p1 && !p1.b.subs.some((x) => /cliente/.test(x.endpoint)) && p1.b.subs.some((x) => /alanna/.test(x.endpoint)));
check("aparelho vencido (410) é desligado", db("sys_inscricoes").find((l) => /velho/.test(l[0]))[6] === "0");
call("enviarComprovante", { token: tokCli2, ensaio_id: r.ensaio.id, parcela: "sinal", arquivo: { tipo: "image/jpeg", base64: img } });
check("comprovante avisa a equipe", pushes.some((p) => /Comprovante de Pix/.test(p.b.titulo)));
pushes.length = 0;
call("decidirComprovante", { token: tokAdm, id: call("comprovantes", { token: tokAdm }).comprovantes[0].id, aprovar: true });
const pc = pushes.find((p) => p.b.titulo === "Pagamento confirmado");
check("Pix aprovado avisa a cliente no celular", pc && pc.b.subs.length === 1 && /cliente/.test(pc.b.subs[0].endpoint), pushes.map((p) => p.b.titulo));
check("desativar avisos", call("removerInscricao", { token: tokCli2, sub: sub("cliente") }).ok && db("sys_inscricoes").find((l) => /cliente/.test(l[0]))[6] === "0");

console.log("Ensaio fora do site e entrega das fotos");
const cliX = call("pessoas", { token: tokAdm }).pessoas.find((p) => p.email === "convite@exemplo.com");
check("cliente não cria ensaio manual", !call("criarEnsaioManual", { token: tokCli2, cliente_id: cliX.id, tipo: "retrato" }).ok);
check("valor pago maior que o total é recusado", !call("criarEnsaioManual", { token: tokAdm, cliente_id: cliX.id, tipo: "retrato", total: "300", pago: "400" }).ok);
r = call("criarEnsaioManual", { token: tokAlan, cliente_id: cliX.id, tipo: "retrato", data: "2026-12-10", total: "420", pago: "210", recebedor: "alanna" });
check("equipe cria ensaio de cliente que não veio pelo site", r.ok, r);
const eM = r.id;
check("financeiro: sinal confirmado e restante previsto", (() => { const l = call("financeiro", { token: tokAdm }).lancamentos.filter((x) => /fora do site/.test(x.descricao)); return l.some((x) => x.situacao === "confirmado" && x.valor === 210) && l.some((x) => x.situacao === "previsto" && x.valor === 210); })());
const jpg2 = Buffer.from("foto-em-alta").toString("base64"), prev = Buffer.from("previa").toString("base64");
r = call("adicionarEntrega", { token: tokAlan, ensaio_id: eM, nome: "IMG_001.jpg", w: 4000, h: 6000, full: { base64: jpg2 }, thumb: { base64: prev } });
check("envia foto da entrega", r.ok, r);
call("adicionarEntrega", { token: tokAlan, ensaio_id: eM, nome: "IMG_002.jpg", w: 6000, h: 4000, full: { base64: jpg2 }, thumb: { base64: prev } });
const pastaCli = root.kids[0].kids.find((k) => k.name === "Clientes").kids[0];
check("pasta própria do ensaio no Drive", pastaCli && /Cliente Convidada/.test(pastaCli.name) && pastaCli.arquivos.length === 4);
check("arquivos da entrega são privados", pastaCli.arquivos.every((a) => !a.compartilhado));
check("não libera sozinho com saldo devendo", call("ensaios", { token: tokAdm }).ensaios.find((x) => x.id === eM).liberado === false);
const tokX = call("entrarComPin", { email: "convite@exemplo.com", pin: "6152" }).token;
r = call("minhasFotos", { token: tokX });
check("cliente vê o ensaio com 2 fotos", r.ok && r.ensaios.length === 1 && r.ensaios[0].fotos.length === 2 && r.ensaios[0].liberado === false && r.ensaios[0].falta === 210, r);
const fid = r.ensaios[0].fotos[0].id;
r = call("arquivoFoto", { token: tokX, id: fid });
check("cliente vê a prévia", r.ok && Buffer.from(r.base64, "base64").toString() === "previa");
check("alta resolução bloqueada antes do pagamento", !call("arquivoFoto", { token: tokX, id: fid, tamanho: "full" }).ok);
check("outra cliente não vê a foto", !call("arquivoFoto", { token: tokCli2, id: fid }).ok);
check("outra cliente não vê o ensaio", !call("minhasFotos", { token: tokCli2 }).ensaios.some((e) => e.id === eM));
mails.length = 0; pushes.length = 0;
check("liberar agora", call("liberarEntrega", { token: tokAdm, ensaio_id: eM }).ok);
check("cliente avisada por e-mail", mails.some((m) => m.to === "convite@exemplo.com" && /fotos chegaram/.test(m.subject)));
r = call("arquivoFoto", { token: tokX, id: fid, tamanho: "full" });
check("depois de liberar baixa em alta", r.ok && Buffer.from(r.base64, "base64").toString() === "foto-em-alta");
check("bloquear de novo", call("liberarEntrega", { token: tokAdm, ensaio_id: eM, bloquear: true }).ok && !call("arquivoFoto", { token: tokX, id: fid, tamanho: "full" }).ok);
// quitar pelo Pix libera sozinho
call("enviarComprovante", { token: tokX, ensaio_id: eM, parcela: "restante", arquivo: { tipo: "image/jpeg", base64: img } });
mails.length = 0;
call("decidirComprovante", { token: tokAdm, id: call("comprovantes", { token: tokAdm }).comprovantes.find((c) => c.ensaio_id === eM).id, aprovar: true });
check("pagou tudo: fotos liberadas e cliente avisada", call("minhasFotos", { token: tokX }).ensaios[0].liberado === true && mails.some((m) => /fotos chegaram/.test(m.subject)));
r = call("criarEnsaioManual", { token: tokAdm, cliente_id: cliX.id, tipo: "evento", total: "0", pago: "0", lancarFinanceiro: false });
call("adicionarEntrega", { token: tokAdm, ensaio_id: r.id, nome: "evento.jpg", w: 10, h: 10, full: { base64: jpg2 }, thumb: { base64: prev } });
check("ensaio sem cobrança: entrega já liberada", call("minhasFotos", { token: tokX }).ensaios.find((e) => e.id === r.id).liberado === true);
check("tirar foto da entrega", call("removerEntrega", { token: tokAdm, id: fid }).ok && call("minhasFotos", { token: tokX }).ensaios.find((e) => e.id === eM).fotos.length === 1);

console.log("Cliente de antes do site, andamento e bônus");
ctx.IMPORTACOES = [{ chave: "teste-antiga", pessoa: { nome: "Cliente Antiga", email: "antiga@exemplo.com", whatsapp: "(62) 98888-0000" },
    ensaio: { tipo: "evento", titulo: "Formatura · 3 eventos", itens: [{ nome: "Culto", entrega: "10 fotos + 1 vídeo", valor: 410 }, { nome: "Jantar", entrega: "10 fotos + 1 vídeo", valor: 410 }, { nome: "Baile", entrega: "10 fotos + 1 vídeo", valor: 430 }],
      total: 1250, pago: 625, recebedor: "alanna", contaSinal: "alanna", etapa: "edicao", prazo: "2026-12-17", bonus: true } }];
call("precos", {}); // qualquer chamada roda a importação
const antiga = call("pessoas", { token: tokAdm }).pessoas.filter((p) => p.email === "antiga@exemplo.com");
check("cliente antiga cadastrada uma vez", antiga.length === 1 && antiga[0].papel === "cliente" && antiga[0].whatsapp === "62988880000");
call("precos", {});
check("importação não duplica", call("pessoas", { token: tokAdm }).pessoas.filter((p) => p.email === "antiga@exemplo.com").length === 1);
const eA = call("ensaios", { token: tokAdm }).ensaios.find((x) => x.cliente === "Cliente Antiga");
check("ensaio importado com itens, etapa, prazo e bônus", eA && eA.itens.length === 3 && eA.etapa === "edicao" && eA.prazo === "2026-12-17" && eA.bonus === true && eA.total === 1250 && eA.pago === 625, eA);
check("financeiro: 625 pago e 625 a receber na conta da Alanna", (() => { const l = call("financeiro", { token: tokAdm }).lancamentos.filter((x) => x.cliente === "Cliente Antiga"); return l.length === 2 && l.every((x) => x.conta === "alanna" && x.valor === 625); })());
call("pedirCodigo", { email: "antiga@exemplo.com" });
r = call("verificarCodigo", { email: "antiga@exemplo.com", codigo: ultimoCodigo("antiga@exemplo.com") });
check("cliente antiga entra no 1º acesso e cria PIN", r.ok && r.etapa === "pin", r);
const tokAnt = call("criarPin", { ticket: r.ticket, pin: "7264" }).token;
r = call("meusEnsaios", { token: tokAnt });
const meuA = r.ensaios[0];
check("painel da cliente: andamento, prazo, bônus e itens", meuA.etapa === "edicao" && meuA.prazo === "2026-12-17" && meuA.bonus === true && meuA.itens[2].valor === 430 && meuA.titulo === "Formatura · 3 eventos", meuA);
check("restante no Pix da Alanna", meuA.pix.quem === "alanna" && meuA.parcelas.find((p) => p.parcela === "restante").valor === 625);
check("cliente não muda a etapa", !call("editarEnsaio", { token: tokAnt, id: eA.id, etapa: "entregue" }).ok);
pushes.length = 0;
check("equipe muda a etapa", call("editarEnsaio", { token: tokAlan, id: eA.id, etapa: "entregue" }).ok && call("meusEnsaios", { token: tokAnt }).ensaios[0].etapa === "entregue");
check("etapa inválida recusada", !call("editarEnsaio", { token: tokAlan, id: eA.id, etapa: "xx" }).ok);
call("editarEnsaio", { token: tokAlan, id: eA.id, etapa: "edicao" });
call("adicionarEntrega", { token: tokAlan, ensaio_id: eA.id, nome: "culto-01.jpg", grupo: "Culto", w: 10, h: 10, full: { base64: jpg2 }, thumb: { base64: prev } });
check("link de vídeo inválido recusado", !call("adicionarVideoEntrega", { token: tokAlan, ensaio_id: eA.id, link: "https://exemplo.com/x" }).ok);
check("vídeo da entrega por link do Drive", call("adicionarVideoEntrega", { token: tokAlan, ensaio_id: eA.id, nome: "Vídeo do Culto", grupo: "Culto", link: "https://drive.google.com/file/d/abc/view" }).ok);
r = call("minhasFotos", { token: tokAnt }).ensaios[0];
check("fotos separadas por evento", r.fotos[0].grupo === "Culto");
check("link do vídeo só aparece depois de liberar", r.videos.length === 1 && r.videos[0].link === "");
call("liberarEntrega", { token: tokAdm, ensaio_id: eA.id });
check("liberado: link do vídeo aparece", call("minhasFotos", { token: tokAnt }).ensaios[0].videos[0].link === "https://drive.google.com/file/d/abc/view");
check("cliente nova pelo site ganha bônus de primeiro contrato", (() => { const tk = entrarNova("nova.bonus@exemplo.com", "Nova Bônus", "62977770000", "8152").token; const e1 = call("criarEnsaio", { token: tk, ...pedido }); const e2 = call("criarEnsaio", { token: tk, ...pedido }); const l = call("meusEnsaios", { token: tk }).ensaios; return l.find((x) => x.id === e1.ensaio.id).bonus === true && l.find((x) => x.id === e2.ensaio.id).bonus === false; })());

console.log("Parceiros");
check("lista pública vazia", call("parceiros", {}).parceiros.length === 0);
check("cliente não cadastra parceiro", !call("salvarParceiro", { token: tokCli2, empresa: "X Studio" }).ok);
check("equipe não cadastra parceiro", !call("salvarParceiro", { token: tokEq2, empresa: "X Studio" }).ok);
const logo = { tipo: "image/png", base64: Buffer.from("png").toString("base64") };
r = call("salvarParceiro", { token: tokAdm, empresa: "Estúdio Luz", tipo: "estudio", site: "estudioluz.com.br", responsavel: "Carla", whatsapp: "(62) 98888-7777",
  instagram: "https://www.instagram.com/estudioluz/", cupom: "amizo10", desconto_pct: "10", oferta: "10% no aluguel do estúdio", logoArquivo: logo });
check("admin cadastra estúdio", r.ok, r);
const pa = r.id;
r = call("parceiros", {});
const pe = r.parceiros[0];
check("aparece no site na hora", r.parceiros.length === 1 && pe.empresa === "Estúdio Luz", r);
check("dados normalizados", pe.site === "https://estudioluz.com.br" && pe.instagram === "estudioluz" && pe.whatsapp === "62988887777" && pe.cupom === "AMIZO10" && pe.desconto_pct === 10, pe);
check("logo pública no Drive", /thumbnail\?id=/.test(pe.logo) && root.kids[0].kids.find((k) => k.name === "Parceiros").arquivos[0].compartilhado === "ANYONE_WITH_LINK:VIEW");
check("responsável não sai no site", !("responsavel" in pe));
check("equipe vê responsável", call("parceirosGestao", { token: tokEq2 }).parceiros[0].responsavel === "Carla");
check("cupom repetido recusado", !call("salvarParceiro", { token: tokAdm, empresa: "Outro", tipo: "maquiadora", cupom: "AMIZO10", desconto_pct: 5 }).ok);
check("desconto inválido", !call("salvarParceiro", { token: tokAdm, empresa: "Outro", cupom: "MAKE5", desconto_pct: 0 }).ok);
check("site inválido", !call("salvarParceiro", { token: tokAdm, empresa: "Outro", site: "javascript:alert(1)" }).ok);
check("instagram inválido", !call("salvarParceiro", { token: tokAdm, empresa: "Outro", instagram: "a b<c" }).ok);
check("cadastra maquiadora", call("salvarParceiro", { token: tokAdm, empresa: "Make da Bia", tipo: "maquiadora", cupom: "BIA15", desconto_pct: "15", whatsapp: "62977776666" }).ok);
check("edita mantendo o cupom", call("salvarParceiro", { token: tokAdm, id: pa, empresa: "Estúdio Luz Goiânia", tipo: "estudio", cupom: "AMIZO10", desconto_pct: 12 }).ok
  && call("parceiros", {}).parceiros.find((p) => p.id === pa).desconto_pct === 12);
check("desativa e some do site", call("salvarParceiro", { token: tokAdm, id: pa, somenteAtivo: false }).ok && !call("parceiros", {}).parceiros.some((p) => p.id === pa));
call("salvarParceiro", { token: tokAdm, id: pa, somenteAtivo: true });
r = call("criarEnsaio", { token: tokCli2, ...pedido, parceiros: [pa, "inventado"] });
check("ensaio guarda o parceiro escolhido", r.ok && r.ensaio.parceiros === pa, r.ensaio && r.ensaio.parceiros);

console.log(`\n${ok} certos, ${falhas} errados`);
process.exit(falhas ? 1 : 0);
