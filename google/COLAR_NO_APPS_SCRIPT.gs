/**
 * Amizo Produções — servidor do site/app (Google Apps Script)
 * ------------------------------------------------------------
 * GitHub (código e site) → este Apps Script (regras, login, avisos) → Drive (planilha = banco de dados).
 *
 * Como instalar: veja google/COMO_INSTALAR.md. Em resumo:
 *   1. Cole este arquivo inteiro em script.google.com (logada na conta da Amizo).
 *   2. Rode a função  instalar  uma vez (cria a pasta, a planilha e as abas no Drive).
 *   3. Implantar → Nova implantação → App da Web → Executar como: Eu · Quem pode acessar: Qualquer pessoa.
 *   4. Mande a URL /exec para o Claude colocar no site (app/js/config.js).
 *
 * Login, igual ao sistema do Sylvio:
 *   - Primeiro acesso em cada aparelho: e-mail → código de 6 números no e-mail (vale 10 min,
 *     5 tentativas, no máximo 5 envios por hora) → quem é nova faz o cadastro → cria um PIN.
 *   - Sessão de 3 dias. Depois de 8 horas, o app pede o PIN de novo.
 *   - 5 PINs errados derrubam a sessão: só se entra de novo pelo e-mail.
 *   - "Esqueci o PIN": código no e-mail → PIN novo, e a equipe é avisada.
 *   - Nada é guardado em texto puro: código, PIN (sal + 300 rodadas de SHA-256) e token só como hash.
 *
 * Quem é quem:
 *   - admin  = a conta dona deste script e os e-mails da linha "admins" da aba Ajustes.
 *   - equipe = e-mails da linha "equipe" da aba Ajustes.
 *   - cliente = qualquer outra pessoa que se cadastra pelo site.
 *   - Quem se cadastra dizendo "sou da equipe" fica AGUARDANDO até um admin liberar no painel.
 *   - Admin também cadastra pessoas pelo painel (equipe ou cliente): a pessoa recebe um convite por e-mail.
 */

const CFG = {
  PASTA: 'Amizo Produções — Sistema',
  PLANILHA: 'Amizo — Banco de dados',
  SUBPASTAS: ['Clientes', 'Comprovantes', 'Contratos', 'Portfólio', 'Backups'],
  CODIGO_MIN: 10,        // validade do código, em minutos
  CODIGO_TENTATIVAS: 5,  // erros permitidos por código
  CODIGO_POR_HORA: 5,    // envios de código por e-mail, por hora
  SESSAO_DIAS: 3,
  PIN_HORAS: 8,
  PIN_ERROS: 5,
  RODADAS: 300,
  TICKET_MIN: 15,        // tempo para terminar cadastro/PIN depois do código
};

const ABAS = {
  Pessoas:     ['id', 'nome', 'email', 'whatsapp', 'papel', 'situacao', 'pin_hash', 'pin_sal', 'pin_erros', 'criado', 'ultimo_acesso'],
  Historico:   ['quando', 'quem', 'acao', 'detalhe'],
  Ajustes:     ['chave', 'valor', 'explicacao'],
  sys_codigos: ['email', 'hash', 'expira', 'tentativas', 'envios', 'janela', 'motivo'],
  sys_tickets: ['ticket_hash', 'email', 'motivo', 'expira'],
  sys_sessoes: ['token_hash', 'pessoa_id', 'criada', 'expira', 'pin_ok_ate', 'ativa'],
  sys_avisos:  ['id', 'para', 'tipo', 'titulo', 'texto', 'criado', 'lido'],
};

const AJUSTES_INICIAIS = [
  ['admins', '', 'E-mails com acesso total ao painel, separados por vírgula. A conta dona do script já é admin.'],
  ['equipe', '', 'E-mails da equipe (veem o painel, sem mexer em ajustes), separados por vírgula.'],
  ['email_avisos', '', 'Para onde vão os avisos por e-mail. Em branco = a conta dona do script.'],
  ['site_url', 'https://amizo-producoes.pages.dev/', 'Endereço do site, usado nos e-mails.'],
  ['pix_recebedor', 'alanna', 'Quem recebe os Pix dos clientes agora: alanna ou alan (controle do teto do MEI).'],
  ['pix_alanna_chave', '', 'Chave Pix aleatória da Alanna. Fica só aqui, nunca no GitHub.'],
  ['pix_alanna_titular', '', 'Nome do titular da conta, como aparece no banco.'],
  ['pix_alanna_banco', '', 'Banco da conta.'],
  ['pix_alan_chave', '', 'Chave Pix aleatória do Alan.'],
  ['pix_alan_titular', '', 'Nome do titular da conta.'],
  ['pix_alan_banco', '', 'Banco da conta.'],
];

/* =========================== INSTALAÇÃO =========================== */

function instalar() {
  const props = PropertiesService.getScriptProperties();
  let pasta = props.getProperty('PASTA_ID') ? DriveApp.getFolderById(props.getProperty('PASTA_ID')) : null;
  if (!pasta) {
    const it = DriveApp.getFoldersByName(CFG.PASTA);
    pasta = it.hasNext() ? it.next() : DriveApp.createFolder(CFG.PASTA);
    props.setProperty('PASTA_ID', pasta.getId());
  }
  CFG.SUBPASTAS.forEach(function (nome) {
    if (!pasta.getFoldersByName(nome).hasNext()) pasta.createFolder(nome);
  });

  let ss = props.getProperty('PLANILHA_ID') ? SpreadsheetApp.openById(props.getProperty('PLANILHA_ID')) : null;
  if (!ss) {
    ss = SpreadsheetApp.create(CFG.PLANILHA);
    DriveApp.getFileById(ss.getId()).moveTo(pasta);
    props.setProperty('PLANILHA_ID', ss.getId());
  }
  Object.keys(ABAS).forEach(function (nome) {
    let sh = ss.getSheetByName(nome);
    if (!sh) sh = ss.insertSheet(nome);
    const cab = ABAS[nome];
    sh.getRange(1, 1, 1000, cab.length).setNumberFormat('@'); // tudo como texto: zeros e telefones intactos
    sh.getRange(1, 1, 1, cab.length).setValues([cab]).setFontWeight('bold');
    sh.setFrozenRows(1);
    if (nome.indexOf('sys_') === 0) sh.hideSheet();
  });
  const padrao = ss.getSheetByName('Página1') || ss.getSheetByName('Sheet1');
  if (padrao && ss.getSheets().length > 1) ss.deleteSheet(padrao);

  const aj = ss.getSheetByName('Ajustes');
  const tem = aj.getDataRange().getValues().map(function (l) { return l[0]; });
  AJUSTES_INICIAIS.forEach(function (l) { if (tem.indexOf(l[0]) < 0) aj.appendRow(l); });

  registrar('instalação', 'instalar', 'pasta e planilha prontas');
  return 'Pronto: pasta "' + CFG.PASTA + '" e planilha "' + CFG.PLANILHA + '" criadas no seu Drive.';
}

/* =========================== API =========================== */

const ACOES = {
  // ação: [nível, função]   níveis: publico | sessao (logado) | pin (logado com PIN em dia) | admin
  pedirCodigo:     ['publico', pedirCodigo],
  verificarCodigo: ['publico', verificarCodigo],
  cadastrar:       ['publico', cadastrar],
  criarPin:        ['publico', criarPin],
  eu:              ['sessao', eu],
  desbloquear:     ['sessao', desbloquear],
  sair:            ['sessao', sair],
  pessoas:         ['admin', listarPessoas],
  alterarPessoa:   ['admin', alterarPessoa],
  criarPessoa:     ['admin', criarPessoa],
  painel:          ['equipe', painel],
  pix:             ['pin', dadosPix],
  avisos:          ['equipe', listarAvisos],
};

function doGet() {
  return json({ ok: true, servico: 'Amizo Produções', versao: 1 });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    const req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const def = ACOES[req.acao];
    if (!def) return json({ ok: false, erro: 'Ação desconhecida.' });
    let ctx = {};
    if (def[0] !== 'publico') {
      ctx = sessaoDe(req.token);
      if (!ctx) return json({ ok: false, erro: 'Sessão expirada. Entre de novo.', sair: true });
      const precisaPin = Number(ctx.sessao.pin_ok_ate) < agora();
      if (precisaPin && req.acao !== 'desbloquear' && req.acao !== 'sair' && req.acao !== 'eu')
        return json({ ok: false, erro: 'Digite o seu PIN.', precisaPin: true });
      if (def[0] === 'admin' && ctx.pessoa.papel !== 'admin') return json({ ok: false, erro: 'Só a administração.' });
      if (def[0] === 'equipe' && ctx.pessoa.papel === 'cliente') return json({ ok: false, erro: 'Só a equipe.' });
    }
    return json(def[1](req, ctx));
  } catch (err) {
    if (err && err.amigavel) return json({ ok: false, erro: err.message });
    console.error(err);
    return json({ ok: false, erro: 'Algo deu errado. Tente de novo.' });
  } finally {
    try { lock.releaseLock(); } catch (e2) {}
  }
}

function json(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON);
}
function falha(msg) { const e = new Error(msg); e.amigavel = true; throw e; }

/* =========================== LOGIN =========================== */

function pedirCodigo(req) {
  const email = emailValido(req.email);
  const motivo = req.motivo === 'esqueci' ? 'esqueci' : 'entrar';
  const pessoa = acharPor('Pessoas', 'email', email);
  if (pessoa && pessoa.situacao === 'bloqueada') falha('Esta conta está bloqueada. Fale com a Amizo.');

  const t = agora();
  let c = acharPor('sys_codigos', 'email', email);
  let envios = 0, janela = t;
  if (c && t - Number(c.janela) < 3600e3) { envios = Number(c.envios); janela = Number(c.janela); }
  if (envios >= CFG.CODIGO_POR_HORA) falha('Muitos códigos pedidos. Espere um pouco e tente de novo.');

  const codigo = ('000000' + (parseInt(Utilities.getUuid().replace(/-/g, '').slice(0, 10), 16) % 1000000)).slice(-6);
  const dados = { email: email, hash: sha(email + ':' + codigo), expira: String(t + CFG.CODIGO_MIN * 60e3),
                  tentativas: '0', envios: String(envios + 1), janela: String(janela), motivo: motivo };
  if (c) atualizar('sys_codigos', c._linha, dados); else inserir('sys_codigos', dados);

  MailApp.sendEmail({
    to: email,
    subject: 'Seu código de acesso · Amizo Produções',
    htmlBody: '<div style="font-family:Arial,sans-serif;font-size:16px;color:#1A1714">' +
      '<p>Seu código para entrar no app da <b>Amizo Produções</b>:</p>' +
      '<p style="font-size:32px;letter-spacing:8px;font-weight:bold">' + codigo + '</p>' +
      '<p>Ele vale por ' + CFG.CODIGO_MIN + ' minutos. Se não foi você, ignore este e-mail.</p></div>',
    name: 'Amizo Produções',
  });
  return { ok: true, novo: !pessoa, temPin: !!(pessoa && pessoa.pin_hash) };
}

function verificarCodigo(req) {
  const email = emailValido(req.email);
  const c = acharPor('sys_codigos', 'email', email);
  if (!c || !c.hash) falha('Peça um código novo.');
  if (Number(c.expira) < agora()) falha('O código venceu. Peça um novo.');
  if (Number(c.tentativas) >= CFG.CODIGO_TENTATIVAS) falha('Muitas tentativas. Peça um código novo.');
  if (sha(email + ':' + String(req.codigo || '').replace(/\D/g, '')) !== c.hash) {
    atualizar('sys_codigos', c._linha, { tentativas: String(Number(c.tentativas) + 1) });
    falha('Código errado. Confira no seu e-mail.');
  }
  atualizar('sys_codigos', c._linha, { hash: '', expira: '0' }); // código usado uma vez só

  const pessoa = acharPor('Pessoas', 'email', email);
  if (!pessoa) return { ok: true, etapa: 'cadastro', ticket: novoTicket(email, 'cadastro') };
  if (!pessoa.pin_hash || c.motivo === 'esqueci') return { ok: true, etapa: 'pin', ticket: novoTicket(email, c.motivo === 'esqueci' ? 'esqueci' : 'pin') };
  if (pessoa.situacao === 'aguardando') return { ok: true, etapa: 'aguardando' };
  return Object.assign({ ok: true, etapa: 'pronto' }, abrirSessao(pessoa));
}

function cadastrar(req) {
  const tk = usarTicket(req.ticket, ['cadastro'], false);
  if (acharPor('Pessoas', 'email', tk.email)) falha('Esta conta já existe. Entre de novo.');
  const nome = limpo(req.nome, 80);
  if (nome.length < 2) falha('Digite o seu nome.');
  const zap = String(req.whatsapp || '').replace(/\D/g, '');
  if (zap.length < 10 || zap.length > 13) falha('Digite o WhatsApp com DDD.');
  let papel = papelDe(tk.email), situacao = 'ativa';
  if (papel === 'cliente' && req.tipo === 'equipe') { papel = 'equipe'; situacao = 'aguardando'; }
  const p = { id: 'P' + Utilities.getUuid().slice(0, 8).toUpperCase(), nome: nome, email: tk.email, whatsapp: zap,
              papel: papel, situacao: situacao, pin_hash: '', pin_sal: '', pin_erros: '0',
              criado: new Date().toISOString(), ultimo_acesso: '' };
  inserir('Pessoas', p);
  registrar(tk.email, 'cadastro', papel + ' · ' + situacao);
  if (situacao === 'aguardando') aviso('equipe', 'Pedido de acesso da equipe', nome + ' (' + tk.email + ') se cadastrou como equipe e aguarda liberação no painel.', 'acesso');
  else aviso('equipe', 'Novo cadastro', nome + ' (' + papel + ') criou uma conta.', 'cadastro');
  return { ok: true, etapa: 'pin', ticket: novoTicket(tk.email, 'pin') };
}

function criarPin(req) {
  const tk = usarTicket(req.ticket, ['pin', 'esqueci'], false); // só gasta o passe quando o PIN é aceito
  const pin = String(req.pin || '');
  if (!/^\d{4,6}$/.test(pin)) falha('O PIN tem de 4 a 6 números.');
  if (pinObvio(pin)) falha('Esse PIN é fácil de adivinhar. Escolha outro.');
  const pessoa = acharPor('Pessoas', 'email', tk.email);
  if (!pessoa) falha('Conta não encontrada.');
  atualizar('sys_tickets', tk._linha, { expira: '0' });
  const sal = Utilities.getUuid().replace(/-/g, '');
  atualizar('Pessoas', pessoa._linha, { pin_hash: hashPin(pin, sal), pin_sal: sal, pin_erros: '0' });
  if (tk.motivo === 'esqueci') {
    registrar(tk.email, 'novo PIN', 'pelo esqueci o PIN');
    aviso('equipe', 'PIN trocado', pessoa.nome + ' criou um PIN novo pelo "esqueci o PIN".', 'seguranca');
  } else registrar(tk.email, 'criou PIN', '');
  const atual = acharPor('Pessoas', 'email', tk.email);
  if (atual.situacao === 'aguardando') return { ok: true, etapa: 'aguardando' };
  return Object.assign({ ok: true, etapa: 'pronto' }, abrirSessao(atual));
}

function desbloquear(req, ctx) {
  const p = ctx.pessoa;
  if (hashPin(String(req.pin || ''), p.pin_sal) === p.pin_hash) {
    atualizar('Pessoas', p._linha, { pin_erros: '0', ultimo_acesso: new Date().toISOString() });
    atualizar('sys_sessoes', ctx.sessao._linha, { pin_ok_ate: String(agora() + CFG.PIN_HORAS * 3600e3) });
    return { ok: true, pessoa: publica(p) };
  }
  const erros = Number(p.pin_erros || 0) + 1;
  atualizar('Pessoas', p._linha, { pin_erros: String(erros) });
  if (erros >= CFG.PIN_ERROS) {
    encerrarSessoes(p.id);
    atualizar('Pessoas', p._linha, { pin_erros: '0' });
    registrar(p.email, 'sessões encerradas', CFG.PIN_ERROS + ' PINs errados');
    return { ok: false, erro: 'PIN errado ' + CFG.PIN_ERROS + ' vezes. Entre de novo pelo e-mail.', sair: true };
  }
  return { ok: false, erro: 'PIN errado. Restam ' + (CFG.PIN_ERROS - erros) + ' tentativas.' };
}

function eu(req, ctx) {
  return { ok: true, pessoa: publica(ctx.pessoa), precisaPin: Number(ctx.sessao.pin_ok_ate) < agora() };
}

function sair(req, ctx) {
  atualizar('sys_sessoes', ctx.sessao._linha, { ativa: '0' });
  return { ok: true };
}

/* =========================== PAINEL =========================== */

function listarPessoas() {
  return { ok: true, pessoas: linhas('Pessoas').map(publica) };
}

function alterarPessoa(req, ctx) {
  const alvo = acharPor('Pessoas', 'id', String(req.id || ''));
  if (!alvo) falha('Pessoa não encontrada.');
  const mud = {};
  if (req.papel) { if (['admin', 'equipe', 'cliente'].indexOf(req.papel) < 0) falha('Papel inválido.'); mud.papel = req.papel; }
  if (req.situacao) { if (['ativa', 'aguardando', 'bloqueada'].indexOf(req.situacao) < 0) falha('Situação inválida.'); mud.situacao = req.situacao; }
  if (alvo.id === ctx.pessoa.id && (mud.papel && mud.papel !== 'admin' || mud.situacao === 'bloqueada')) falha('Você não pode tirar o seu próprio acesso.');
  atualizar('Pessoas', alvo._linha, mud);
  if (mud.situacao && mud.situacao !== 'ativa') encerrarSessoes(alvo.id);
  if (mud.situacao === 'ativa' && alvo.situacao === 'aguardando') convite(alvo.email, alvo.nome, 'Seu acesso à equipe foi liberado');
  registrar(ctx.pessoa.email, 'alterou pessoa', alvo.email + ' ' + JSON.stringify(mud));
  return { ok: true };
}

function criarPessoa(req, ctx) {
  const email = emailValido(req.email);
  if (acharPor('Pessoas', 'email', email)) falha('Já existe uma conta com este e-mail.');
  const nome = limpo(req.nome, 80);
  if (nome.length < 2) falha('Digite o nome.');
  const zap = String(req.whatsapp || '').replace(/\D/g, '');
  if (zap && (zap.length < 10 || zap.length > 13)) falha('WhatsApp com DDD, ou deixe em branco.');
  const papel = ['admin', 'equipe', 'cliente'].indexOf(req.papel) >= 0 ? req.papel : 'cliente';
  inserir('Pessoas', { id: 'P' + Utilities.getUuid().slice(0, 8).toUpperCase(), nome: nome, email: email, whatsapp: zap,
    papel: papel, situacao: 'ativa', pin_hash: '', pin_sal: '', pin_erros: '0', criado: new Date().toISOString(), ultimo_acesso: '' });
  registrar(ctx.pessoa.email, 'cadastrou pessoa', email + ' · ' + papel);
  convite(email, nome, papel === 'cliente' ? 'Sua área de cliente na Amizo está pronta' : 'Você foi adicionada à equipe Amizo');
  return { ok: true };
}

function convite(email, nome, assunto) {
  MailApp.sendEmail({ to: email, subject: assunto + ' · Amizo Produções', name: 'Amizo Produções',
    htmlBody: '<div style="font-family:Arial,sans-serif;font-size:16px;color:#1A1714"><p>Olá, ' + escapar(nome.split(' ')[0]) + '!</p>' +
      '<p>' + escapar(assunto) + '. Para entrar, abra o link abaixo e use este e-mail: você recebe um código e cria o seu PIN.</p>' +
      '<p><a href="' + ajuste('site_url') + 'entrar.html">Entrar no app da Amizo</a></p></div>' });
}

function listarAvisos(req, ctx) {
  const meus = linhas('sys_avisos').filter(function (a) { return a.para === 'equipe' || a.para === ctx.pessoa.id; });
  return { ok: true, avisos: meus.slice(-50).reverse().map(function (a) { return { tipo: a.tipo, titulo: a.titulo, texto: a.texto, criado: a.criado }; }) };
}

function dadosPix(req, ctx) {
  // A cliente recebe só a chave de quem está recebendo agora; a equipe vê as duas.
  const um = function (q) { return { quem: q, chave: ajuste('pix_' + q + '_chave'), titular: ajuste('pix_' + q + '_titular'), banco: ajuste('pix_' + q + '_banco') }; };
  const atual = ajuste('pix_recebedor') === 'alan' ? 'alan' : 'alanna';
  if (!um(atual).chave) falha('A chave Pix ainda não foi cadastrada na planilha.');
  return ctx.pessoa.papel === 'cliente' ? { ok: true, pix: um(atual) } : { ok: true, pix: um(atual), contas: [um('alanna'), um('alan')] };
}

function painel(req, ctx) {
  const ps = linhas('Pessoas'), av = linhas('sys_avisos').filter(function (a) { return a.para === 'equipe'; });
  const conta = function (f) { return ps.filter(f).length; };
  return { ok: true,
    numeros: {
      clientes: conta(function (p) { return p.papel === 'cliente' && p.situacao === 'ativa'; }),
      equipe: conta(function (p) { return p.papel !== 'cliente' && p.situacao === 'ativa'; }),
      aguardando: conta(function (p) { return p.situacao === 'aguardando'; }),
      pix: av.filter(function (a) { return a.tipo === 'pix' && a.lido !== '1'; }).length,
    },
    podeGerenciar: ctx.pessoa.papel === 'admin' };
}

/* =========================== SESSÕES E TICKETS =========================== */

function abrirSessao(pessoa) {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); // 64 caracteres
  const t = agora();
  inserir('sys_sessoes', { token_hash: sha(token), pessoa_id: pessoa.id, criada: String(t),
    expira: String(t + CFG.SESSAO_DIAS * 86400e3), pin_ok_ate: String(t + CFG.PIN_HORAS * 3600e3), ativa: '1' });
  atualizar('Pessoas', pessoa._linha, { ultimo_acesso: new Date().toISOString(), pin_erros: '0' });
  return { token: token, pessoa: publica(pessoa) };
}

function sessaoDe(token) {
  if (!token || String(token).length !== 64) return null;
  const s = acharPor('sys_sessoes', 'token_hash', sha(String(token)));
  if (!s || s.ativa !== '1' || Number(s.expira) < agora()) return null;
  const p = acharPor('Pessoas', 'id', s.pessoa_id);
  if (!p || p.situacao !== 'ativa') return null;
  return { sessao: s, pessoa: p };
}

function encerrarSessoes(pessoaId) {
  linhas('sys_sessoes').forEach(function (s) {
    if (s.pessoa_id === pessoaId && s.ativa === '1') atualizar('sys_sessoes', s._linha, { ativa: '0' });
  });
}

function novoTicket(email, motivo) {
  const tk = Utilities.getUuid().replace(/-/g, '');
  inserir('sys_tickets', { ticket_hash: sha(tk), email: email, motivo: motivo, expira: String(agora() + CFG.TICKET_MIN * 60e3) });
  return tk;
}

function usarTicket(ticket, motivos, apagar) {
  const t = acharPor('sys_tickets', 'ticket_hash', sha(String(ticket || '')));
  if (!t || Number(t.expira) < agora() || motivos.indexOf(t.motivo) < 0) falha('O tempo acabou. Comece de novo pelo e-mail.');
  if (apagar) atualizar('sys_tickets', t._linha, { expira: '0' });
  return t;
}

/* =========================== REGRAS =========================== */

function papelDe(email) {
  const lista = function (chave) {
    return String(ajuste(chave) || '').toLowerCase().split(/[,;\s]+/).filter(String);
  };
  const dono = String(Session.getEffectiveUser().getEmail() || '').toLowerCase();
  if (email === dono || lista('admins').indexOf(email) >= 0) return 'admin';
  if (lista('equipe').indexOf(email) >= 0) return 'equipe';
  return 'cliente';
}

function pinObvio(pin) {
  if (/^(\d)\1+$/.test(pin)) return true;                       // 0000, 1111
  const seq = '0123456789012345', inv = '9876543210987654';
  if (seq.indexOf(pin) >= 0 || inv.indexOf(pin) >= 0) return true; // 1234, 4321
  return ['1212', '6969', '1122', '2580', '0852', '123123', '121212', '112233'].indexOf(pin) >= 0;
}

function publica(p) {
  return { id: p.id, nome: p.nome, email: p.email, whatsapp: p.whatsapp, papel: p.papel, situacao: p.situacao, criado: p.criado, ultimo_acesso: p.ultimo_acesso };
}

function emailValido(v) {
  const e = String(v || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) || e.length > 120) falha('Digite um e-mail válido.');
  return e;
}

function limpo(v, max) {
  return String(v || '').replace(/[\u0000-\u001f]/g, ' ').trim().slice(0, max);
}

/* =========================== AVISOS =========================== */

function aviso(para, titulo, texto, tipo) {
  // tipo: cadastro | acesso | seguranca | pix (comprovante para conferir) | orcamento | reserva ...
  inserir('sys_avisos', { id: 'A' + agora(), para: para, tipo: tipo || 'geral', titulo: titulo, texto: texto, criado: new Date().toISOString(), lido: '0' });
  if (para === 'equipe') {
    const destino = ajuste('email_avisos') || Session.getEffectiveUser().getEmail();
    if (destino) MailApp.sendEmail({ to: destino, subject: '[Amizo] ' + titulo, htmlBody: '<p>' + escapar(texto) + '</p><p><a href="' + ajuste('site_url') + 'entrar.html">Abrir o painel</a></p>', name: 'App Amizo' });
  }
  // Notificação no celular (Web Push): entra na próxima etapa, com o "carteiro" de push.
}

function escapar(s) {
  return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; });
}

/* =========================== DADOS (planilha como banco) =========================== */

function planilha() {
  const id = PropertiesService.getScriptProperties().getProperty('PLANILHA_ID');
  if (!id) falha('O sistema ainda não foi instalado. Rode a função instalar.');
  return SpreadsheetApp.openById(id);
}

function aba(nome) { return planilha().getSheetByName(nome); }

function linhas(nome) {
  const v = aba(nome).getDataRange().getValues();
  const cab = v[0];
  const out = [];
  for (let i = 1; i < v.length; i++) {
    const o = { _linha: i + 1 };
    cab.forEach(function (k, j) { o[k] = v[i][j] === null || v[i][j] === undefined ? '' : String(v[i][j]); });
    out.push(o);
  }
  return out;
}

function acharPor(nome, campo, valor) {
  const l = linhas(nome);
  for (let i = l.length - 1; i >= 0; i--) if (l[i][campo] === valor) return l[i];
  return null;
}

function seguro(v) {
  const s = String(v === null || v === undefined ? '' : v);
  // O apóstrofo faz a planilha guardar como TEXTO: ninguém injeta fórmula ("=...")
  // e telefones, códigos e hashes não viram número nem perdem zeros.
  return s === '' ? '' : "'" + s;
}

function inserir(nome, obj) {
  aba(nome).appendRow(ABAS[nome].map(function (k) { return seguro(obj[k]); }));
}

function atualizar(nome, linha, mud) {
  const sh = aba(nome), cab = ABAS[nome];
  const atual = sh.getRange(linha, 1, 1, cab.length).getValues()[0];
  const nova = cab.map(function (k, j) { return seguro(k in mud ? mud[k] : atual[j]); });
  sh.getRange(linha, 1, 1, cab.length).setValues([nova]);
}

function ajuste(chave) {
  const a = acharPor('Ajustes', 'chave', chave);
  return a ? a.valor : '';
}

function registrar(quem, acao, detalhe) {
  try { inserir('Historico', { quando: new Date().toISOString(), quem: quem, acao: acao, detalhe: detalhe }); } catch (e) {}
}

/* =========================== CRIPTOGRAFIA =========================== */

function sha(texto) {
  const b = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, texto, Utilities.Charset.UTF_8);
  return b.map(function (x) { return ('0' + (x & 255).toString(16)).slice(-2); }).join('');
}

function hashPin(pin, sal) {
  let h = sal + ':' + pin;
  for (let i = 0; i < CFG.RODADAS; i++) h = sha(sal + h);
  return h;
}

function agora() { return Date.now(); }
