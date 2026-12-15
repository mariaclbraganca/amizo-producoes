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
 *   - Conta OFICIAL da equipe (a dona do script, eternos.fotobook@gmail.com): depois do código, a pessoa escolhe
 *     o seu perfil (Alanna, Alan, Aruã… linha perfis_equipe em Ajustes) e usa o PIN DELA. Tudo o que fizer fica
 *     registrado no nome do perfil: quem aprovou Pix, quem lançou despesa etc.
 */

// Versão da estrutura da planilha. Ao mudar abas/colunas, aumente: o servidor completa a planilha sozinho (sem apagar nada).
const ESQUEMA = '8';

const CFG = {
  PASTA: 'Amizo Produções — Sistema',
  PLANILHA: 'Amizo — Banco de dados',
  FINANCEIRO: 'Amizo — Financeiro',
  SUBPASTAS: ['Clientes', 'Comprovantes', 'Contratos', 'Portfólio', 'Parceiros', 'Backups'],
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
  sys_sessoes: ['token_hash', 'pessoa_id', 'criada', 'expira', 'pin_ok_ate', 'ativa', 'perfil_id'],
  Perfis:      ['id', 'nome', 'pin_hash', 'pin_sal', 'pin_erros', 'ativo', 'criado'],
  Portfolio:   ['id', 'origem', 'categoria', 'titulo', 'tipo', 'full', 'thumb', 'w', 'h', 'ordem', 'ativo', 'destaque', 'criado', 'por'],
  sys_inscricoes: ['endpoint', 'p256dh', 'auth', 'pessoa_id', 'perfil', 'criado', 'ativo', 'ultimo_status'],
  Videos:      ['id', 'origem', 'ref', 'poster', 'titulo', 'descricao', 'vertical', 'ordem', 'ativo', 'criado', 'por'],
  sys_avisos:  ['id', 'para', 'tipo', 'titulo', 'texto', 'criado', 'lido', 'ref'],
  Precos:      ['chave', 'valor', 'rotulo'],
  Ensaios:     ['id', 'cliente_id', 'cliente', 'email', 'tipo', 'entrega', 'horas', 'data', 'hora', 'cep', 'endereco', 'km',
                'valor_sessao', 'combustivel', 'extras', 'desconto', 'total', 'pago', 'recebedor', 'situacao', 'criado', 'parceiros',
                'origem', 'liberado', 'pasta_id', 'titulo', 'itens', 'etapa', 'prazo', 'bonus'],
  Entregas:    ['id', 'ensaio_id', 'cliente_id', 'nome', 'full_id', 'thumb_id', 'w', 'h', 'ordem', 'ativo', 'criado', 'por', 'grupo', 'tipo', 'link'],
  Parceiros:   ['id', 'empresa', 'tipo', 'site', 'responsavel', 'whatsapp', 'instagram', 'cupom', 'desconto_pct', 'oferta',
                'logo', 'ativo', 'anuncio_home', 'criado', 'atualizado'],
};

// Planilha separada do financeiro (alimentada pelo app; a aba Resumo tem fórmulas para ver no Google Planilhas)
const ABAS_FIN = {
  'Lançamentos': ['id', 'data', 'tipo', 'situacao', 'categoria', 'descricao', 'valor', 'conta', 'ensaio_id', 'cliente', 'parcela',
                  'comprovante', 'registrado_por', 'criado', 'conferido_por'],
};
const NUMEROS = { 'Lançamentos': ['valor'] }; // gravados como número, para as fórmulas somarem

const PRECOS_INICIAIS = [
  ['foto_1h', '220', 'Ensaio de fotos · 1 hora'],
  ['foto_2h', '420', 'Ensaio de fotos · 2 horas'],
  ['foto_hora_extra', '220', 'Fotos · cada hora depois de 2'],
  ['video_hora', '220', 'Vídeo curto · por hora'],
  ['ambos_hora', '330', 'Foto + vídeo · por hora (equipe de 2)'],
  ['evento_hora', '330', 'Evento · por hora (equipe de 2)'],
  ['evento_min_horas', '2', 'Evento · mínimo de horas'],
  ['video_extra', '150', 'Vídeo extra'],
  ['fotos_por_hora', '20', 'Fotos tratadas por hora'],
  ['consumo_km_l', '9', 'Consumo do carro (km por litro)'],
  ['gasolina_litro', '6.89', 'Preço do litro da gasolina'],
  ['sinal_pct', '50', 'Sinal para reservar (%)'],
  ['cupons', 'PARCEIRA10=10', 'Códigos de desconto: CODIGO=porcentagem, separados por vírgula'],
];

const AJUSTES_INICIAIS = [
  ['admins', '', 'E-mails com acesso total ao painel, separados por vírgula. A conta dona do script já é admin.'],
  ['equipe', '', 'E-mails da equipe (veem o painel, sem mexer em ajustes), separados por vírgula.'],
  ['email_avisos', '', 'Para onde vão os avisos por e-mail. Em branco = a conta dona do script.'],
  ['perfis_equipe', 'Alanna, Alan, Aruã', 'Quem usa a conta oficial da equipe. Cada perfil tem o próprio PIN. Separe por vírgula.'],
  ['site_url', 'https://amizo-producoes.pages.dev/', 'Endereço do site, usado nos e-mails.'],
  ['ultimo_recebedor', 'alan', 'Quem recebeu o último ensaio. O próximo vai para a outra pessoa (alternância).'],
  ['teto_mei', '81000', 'Teto anual de faturamento de cada MEI (R$). Mude quando o limite subir.'],
  ['alerta_mei_pct', '80', 'Avisar quando um MEI chegar a esta porcentagem do teto.'],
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
  const tem = aj.getDataRange().getValues().map(function (l) { return String(l[0]).replace(/^'/, ''); });
  AJUSTES_INICIAIS.forEach(function (l) {
    if (tem.indexOf(l[0]) >= 0) return;
    const seg = (typeof SEGREDOS !== 'undefined' && SEGREDOS[l[0]]) || l[1]; // chaves Pix vêm do arquivo local de segredos
    aj.appendRow([l[0], seg ? "'" + seg : '', l[2]]);
  });
  const pr = ss.getSheetByName('Precos');
  const temP = pr.getDataRange().getValues().map(function (l) { return String(l[0]).replace(/^'/, ''); });
  PRECOS_INICIAIS.forEach(function (l) { if (temP.indexOf(l[0]) < 0) pr.appendRow(["'" + l[0], "'" + l[1], l[2]]); });

  // planilha do financeiro
  let fin = props.getProperty('FINANCEIRO_ID') ? SpreadsheetApp.openById(props.getProperty('FINANCEIRO_ID')) : null;
  if (!fin) {
    fin = SpreadsheetApp.create(CFG.FINANCEIRO);
    DriveApp.getFileById(fin.getId()).moveTo(pasta);
    props.setProperty('FINANCEIRO_ID', fin.getId());
  }
  const cabL = ABAS_FIN['Lançamentos'];
  let lan = fin.getSheetByName('Lançamentos');
  if (!lan) lan = fin.insertSheet('Lançamentos');
  lan.getRange(1, 1, 1000, cabL.length).setNumberFormat('@');
  lan.getRange(1, 7, 1000, 1).setNumberFormat('#,##0.00');
  lan.getRange(1, 1, 1, cabL.length).setValues([cabL]).setFontWeight('bold');
  lan.setFrozenRows(1);
  let res = fin.getSheetByName('Resumo');
  if (!res) res = fin.insertSheet('Resumo', 0);
  montarResumo(res);
  const pad2 = fin.getSheetByName('Página1') || fin.getSheetByName('Sheet1');
  if (pad2 && fin.getSheets().length > 1) fin.deleteSheet(pad2);

  props.setProperty('ESQUEMA', ESQUEMA);
  semearPortfolio();
  registrar('instalação', 'instalar', 'estrutura ' + ESQUEMA);
  return 'Pronto: pasta "' + CFG.PASTA + '", planilha "' + CFG.PLANILHA + '" e planilha "' + CFG.FINANCEIRO + '" criadas no seu Drive.';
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
  entrarPerfil:    ['publico', entrarPerfil],
  comoEntrar:      ['publico', comoEntrar],
  entrarComPin:    ['publico', entrarComPin],
  trocarPerfil:    ['sessao', trocarPerfil],
  pessoas:         ['admin', listarPessoas],
  alterarPessoa:   ['admin', alterarPessoa],
  criarPessoa:     ['admin', criarPessoa],
  painel:          ['equipe', painel],
  pix:             ['pin', dadosPix],
  avisos:          ['equipe', listarAvisos],
  precos:          ['publico', verPrecos],
  salvarPrecos:    ['admin', salvarPrecos],
  criarEnsaio:     ['pin', criarEnsaio],
  meusEnsaios:     ['pin', meusEnsaios],
  enviarComprovante: ['pin', enviarComprovante],
  comprovantes:    ['equipe', listarComprovantes],
  decidirComprovante: ['equipe', decidirComprovante],
  financeiro:      ['equipe', resumoFinanceiro],
  lancar:          ['admin', lancar],
  anularLancamento: ['admin', anularLancamento],
  salvarMei:       ['admin', salvarMei],
  ensaios:         ['equipe', listarEnsaios],
  criarEnsaioManual: ['equipe', criarEnsaioManual],
  adicionarEntrega: ['equipe', adicionarEntrega],
  removerEntrega:  ['equipe', removerEntrega],
  liberarEntrega:  ['equipe', liberarEntrega],
  entregaGestao:   ['equipe', entregaGestao],
  minhasFotos:     ['pin', minhasFotos],
  editarEnsaio:    ['equipe', editarEnsaio],
  adicionarVideoEntrega: ['equipe', adicionarVideoEntrega],
  arquivoFoto:     ['pin', arquivoFoto],
  parceiros:       ['publico', parceirosPublicos],
  parceirosGestao: ['equipe', parceirosGestao],
  salvarParceiro:  ['admin', salvarParceiro],
  portfolio:       ['publico', portfolioPublico],
  salvarInscricao: ['sessao', salvarInscricao],
  removerInscricao: ['sessao', removerInscricao],
  portfolioGestao: ['equipe', portfolioGestao],
  adicionarFoto:   ['equipe', adicionarFoto],
  editarFoto:      ['equipe', editarFoto],
  adicionarVideo:  ['equipe', adicionarVideo],
  editarVideo:     ['equipe', editarVideo],
};

function atualizarEstrutura() {
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty('PLANILHA_ID')) return;
  if (props.getProperty('ESQUEMA') !== ESQUEMA) instalar(); // cria abas e colunas novas e linhas de Ajustes que faltam; não apaga nada
  importarPendentes();
}

function doGet() {
  // Primeira visita da dona ao link /exec: instala sozinho (cria a pasta e as planilhas no Drive)
  if (!PropertiesService.getScriptProperties().getProperty('FINANCEIRO_ID')) {
    const lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      if (!PropertiesService.getScriptProperties().getProperty('FINANCEIRO_ID')) return json({ ok: true, instalado: instalar() });
    } finally { lock.releaseLock(); }
  }
  atualizarEstrutura();
  return json({ ok: true, servico: 'Amizo Produções', versao: 1, estrutura: PropertiesService.getScriptProperties().getProperty('ESQUEMA') });
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  try {
    lock.waitLock(20000);
    atualizarEstrutura();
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

  let pessoa = acharPor('Pessoas', 'email', email);
  if (!pessoa && papelDe(email) !== 'cliente') { // conta da equipe: cria sozinha, sem formulário de cadastro
    inserir('Pessoas', { id: 'P' + Utilities.getUuid().slice(0, 8).toUpperCase(), nome: 'Equipe Amizo', email: email, whatsapp: '',
      papel: papelDe(email), situacao: 'ativa', pin_hash: '', pin_sal: '', pin_erros: '0', criado: new Date().toISOString(), ultimo_acesso: '' });
    pessoa = acharPor('Pessoas', 'email', email);
  }
  if (!pessoa) return { ok: true, etapa: 'cadastro', ticket: novoTicket(email, 'cadastro') };
  if (pessoa.papel !== 'cliente' && pessoa.situacao === 'ativa') {
    const ps = garantirPerfis();
    if (ps.length) return { ok: true, etapa: 'perfil', ticket: novoTicket(email, c.motivo === 'esqueci' ? 'esqueci' : 'perfil'), redefinir: c.motivo === 'esqueci',
      perfis: ps.map(function (x) { return { nome: x.nome, temPin: !!x.pin_hash }; }) };
  }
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
  if (ctx.perfil) return desbloquearPerfil(req, ctx);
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
  return { ok: true, pessoa: publica(ctx.pessoa, ctx.perfil), precisaPin: Number(ctx.sessao.pin_ok_ate) < agora(),
    perfis: ctx.perfil ? garantirPerfis().map(function (x) { return { nome: x.nome, temPin: !!x.pin_hash }; }) : undefined };
}

/* ---------- perfis da conta oficial da equipe ---------- */

function garantirPerfis() {
  const nomes = String(ajuste('perfis_equipe') || '').split(',').map(function (n) { return limpo(n, 30); }).filter(String);
  const atuais = linhas('Perfis');
  nomes.forEach(function (n) {
    if (!atuais.some(function (x) { return x.nome.toLowerCase() === n.toLowerCase(); }))
      inserir('Perfis', { id: 'F' + Utilities.getUuid().slice(0, 6).toUpperCase(), nome: n, pin_hash: '', pin_sal: '', pin_erros: '0', ativo: '1', criado: new Date().toISOString() });
  });
  return linhas('Perfis').filter(function (x) {
    const ativo = nomes.some(function (n) { return n.toLowerCase() === x.nome.toLowerCase(); });
    if ((x.ativo === '1') !== ativo) atualizar('Perfis', x._linha, { ativo: ativo ? '1' : '0' });
    return ativo;
  });
}

function acharPerfil(nome) {
  const pf = garantirPerfis().filter(function (x) { return x.nome.toLowerCase() === String(nome || '').trim().toLowerCase(); })[0];
  return pf || falha('Escolha quem é você.');
}

function conferirPinPerfil(pf, pin) {
  if (hashPin(String(pin || ''), pf.pin_sal) === pf.pin_hash) { atualizar('Perfis', pf._linha, { pin_erros: '0' }); return true; }
  const erros = Number(pf.pin_erros || 0) + 1;
  atualizar('Perfis', pf._linha, { pin_erros: String(erros) });
  return erros;
}

function entrarPerfil(req) {
  const tk = usarTicket(req.ticket, ['perfil', 'esqueci'], false);
  const pessoa = acharPor('Pessoas', 'email', tk.email);
  if (!pessoa || pessoa.papel === 'cliente') falha('Esta conta não é da equipe.');
  const pf = acharPerfil(req.perfil), pin = String(req.pin || '');
  if (tk.motivo === 'esqueci' || !pf.pin_hash) { // primeiro acesso do perfil ou PIN esquecido: cria o PIN
    if (!/^\d{4,6}$/.test(pin)) falha('O PIN tem de 4 a 6 números.');
    if (pinObvio(pin)) falha('Esse PIN é fácil de adivinhar. Escolha outro.');
    const sal = Utilities.getUuid().replace(/-/g, '');
    atualizar('Perfis', pf._linha, { pin_hash: hashPin(pin, sal), pin_sal: sal, pin_erros: '0' });
    registrar(pf.nome, tk.motivo === 'esqueci' ? 'novo PIN' : 'criou PIN', 'perfil da equipe');
    if (tk.motivo === 'esqueci') aviso('equipe', 'PIN trocado', pf.nome + ' criou um PIN novo pelo "esqueci o PIN".', 'seguranca');
  } else {
    const ok = conferirPinPerfil(pf, pin);
    if (ok !== true) {
      if (ok >= CFG.PIN_ERROS) {
        atualizar('sys_tickets', tk._linha, { expira: '0' }); atualizar('Perfis', pf._linha, { pin_erros: '0' });
        registrar(pf.nome, 'bloqueio de PIN', CFG.PIN_ERROS + ' PINs errados');
        return { ok: false, erro: 'PIN errado ' + CFG.PIN_ERROS + ' vezes. Peça um código novo ou use "Esqueci o PIN".', sair: true };
      }
      falha('PIN errado. Restam ' + (CFG.PIN_ERROS - ok) + ' tentativas.');
    }
  }
  atualizar('sys_tickets', tk._linha, { expira: '0' });
  registrar(pf.nome, 'entrou', tk.email);
  return Object.assign({ ok: true, etapa: 'pronto' }, abrirSessao(pessoa, acharPerfil(pf.nome)));
}

function desbloquearPerfil(req, ctx) {
  const ok = conferirPinPerfil(ctx.perfil, req.pin);
  if (ok === true) {
    atualizar('sys_sessoes', ctx.sessao._linha, { pin_ok_ate: String(agora() + CFG.PIN_HORAS * 3600e3) });
    return { ok: true, pessoa: publica(ctx.pessoa, ctx.perfil) };
  }
  if (ok >= CFG.PIN_ERROS) {
    atualizar('sys_sessoes', ctx.sessao._linha, { ativa: '0' }); atualizar('Perfis', ctx.perfil._linha, { pin_erros: '0' });
    registrar(ctx.perfil.nome, 'sessão encerrada', CFG.PIN_ERROS + ' PINs errados');
    return { ok: false, erro: 'PIN errado ' + CFG.PIN_ERROS + ' vezes. Entre de novo pelo e-mail.', sair: true };
  }
  return { ok: false, erro: 'PIN errado. Restam ' + (CFG.PIN_ERROS - ok) + ' tentativas.' };
}

function trocarPerfil(req, ctx) {
  if (!ctx.perfil) falha('Só na conta da equipe.');
  const pf = acharPerfil(req.perfil);
  if (!pf.pin_hash) falha(pf.nome + ' ainda não criou o PIN: saia e entre pelo e-mail escolhendo ' + pf.nome + '.');
  const ok = conferirPinPerfil(pf, req.pin);
  if (ok !== true) return { ok: false, erro: ok >= CFG.PIN_ERROS ? 'Muitos PINs errados para ' + pf.nome + '.' : 'PIN errado.' };
  atualizar('sys_sessoes', ctx.sessao._linha, { perfil_id: pf.id, pin_ok_ate: String(agora() + CFG.PIN_HORAS * 3600e3) });
  registrar(pf.nome, 'trocou de perfil', 'antes: ' + ctx.perfil.nome);
  return { ok: true, pessoa: publica(ctx.pessoa, pf) };
}

/* ---------- entrar de novo só com o PIN (o código no e-mail é só no primeiro acesso) ---------- */

function comoEntrar(req) {
  const email = emailValido(req.email);
  const p = acharPor('Pessoas', 'email', email);
  if (p && p.situacao === 'bloqueada') falha('Esta conta está bloqueada. Fale com a Amizo.');
  const equipe = p ? p.papel !== 'cliente' : papelDe(email) !== 'cliente';
  if (equipe && p && p.situacao === 'ativa')
    return { ok: true, modo: 'equipe', perfis: garantirPerfis().map(function (x) { return { nome: x.nome, temPin: !!x.pin_hash }; }) };
  if (!equipe && p && p.pin_hash && p.situacao === 'ativa') return { ok: true, modo: 'pin' };
  return { ok: true, modo: 'codigo' }; // primeiro acesso: código no e-mail
}

function entrarComPin(req) {
  const email = emailValido(req.email), pin = String(req.pin || '');
  const p = acharPor('Pessoas', 'email', email);
  if (!p || p.situacao !== 'ativa') return { ok: false, erro: 'Primeiro acesso: vamos mandar um código para o seu e-mail.', primeiroAcesso: true };
  const bloqueado = 'PIN errado ' + CFG.PIN_ERROS + ' vezes. Por segurança, entre pelo código no e-mail.';
  if (p.papel !== 'cliente') {
    const pf = acharPerfil(req.perfil);
    if (!pf.pin_hash) return { ok: false, erro: 'Primeiro acesso de ' + pf.nome + ': vamos mandar um código para o e-mail.', primeiroAcesso: true };
    if (Number(pf.pin_erros || 0) >= CFG.PIN_ERROS) return { ok: false, erro: bloqueado, porCodigo: true };
    const ok = conferirPinPerfil(pf, pin);
    if (ok !== true) {
      registrar(pf.nome, 'PIN errado', email);
      return ok >= CFG.PIN_ERROS ? { ok: false, erro: bloqueado, porCodigo: true } : { ok: false, erro: 'PIN errado. Restam ' + (CFG.PIN_ERROS - ok) + ' tentativas.' };
    }
    registrar(pf.nome, 'entrou com PIN', email);
    return Object.assign({ ok: true, etapa: 'pronto' }, abrirSessao(p, acharPerfil(pf.nome)));
  }
  if (!p.pin_hash) return { ok: false, erro: 'Primeiro acesso: vamos mandar um código para o seu e-mail.', primeiroAcesso: true };
  if (Number(p.pin_erros || 0) >= CFG.PIN_ERROS) return { ok: false, erro: bloqueado, porCodigo: true };
  if (hashPin(pin, p.pin_sal) !== p.pin_hash) {
    const erros = Number(p.pin_erros || 0) + 1;
    atualizar('Pessoas', p._linha, { pin_erros: String(erros) });
    return erros >= CFG.PIN_ERROS ? { ok: false, erro: bloqueado, porCodigo: true } : { ok: false, erro: 'PIN errado. Restam ' + (CFG.PIN_ERROS - erros) + ' tentativas.' };
  }
  registrar(email, 'entrou com PIN', '');
  return Object.assign({ ok: true, etapa: 'pronto' }, abrirSessao(p)); // abrirSessao zera os erros
}

function quem(ctx) { return ctx.perfil ? ctx.perfil.nome : ctx.pessoa.email; }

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
  registrar(quem(ctx), 'alterou pessoa', alvo.email + ' ' + JSON.stringify(mud));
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
  registrar(quem(ctx), 'cadastrou pessoa', email + ' · ' + papel);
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

function contaPix(q) {
  return { quem: q, chave: ajuste('pix_' + q + '_chave'), titular: ajuste('pix_' + q + '_titular'), banco: ajuste('pix_' + q + '_banco') };
}

function dadosPix(req, ctx) {
  // Equipe: as duas contas e quem recebe o próximo ensaio. Cliente: use meusEnsaios (cada ensaio tem o seu recebedor).
  if (ctx.pessoa.papel === 'cliente') falha('Abra o seu ensaio para ver o Pix.');
  return { ok: true, contas: [contaPix('alanna'), contaPix('alan')], proximo: proximoRecebedor(false) };
}

function painel(req, ctx) {
  const ps = linhas('Pessoas'), av = linhas('sys_avisos').filter(function (a) { return a.para === 'equipe'; });
  const conta = function (f) { return ps.filter(f).length; };
  const aConferir = linhas('Lançamentos').filter(function (l) { return l.situacao === 'a conferir'; }).length;
  return { ok: true,
    numeros: {
      clientes: conta(function (p) { return p.papel === 'cliente' && p.situacao === 'ativa'; }),
      equipe: conta(function (p) { return p.papel !== 'cliente' && p.situacao === 'ativa'; }),
      aguardando: conta(function (p) { return p.situacao === 'aguardando'; }),
      pix: aConferir,
    },
    podeGerenciar: ctx.pessoa.papel === 'admin' };
}

/* =========================== SESSÕES E TICKETS =========================== */

function abrirSessao(pessoa, perfil) {
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, ''); // 64 caracteres
  const t = agora();
  inserir('sys_sessoes', { token_hash: sha(token), pessoa_id: pessoa.id, criada: String(t),
    expira: String(t + CFG.SESSAO_DIAS * 86400e3), pin_ok_ate: String(t + CFG.PIN_HORAS * 3600e3), ativa: '1', perfil_id: perfil ? perfil.id : '' });
  atualizar('Pessoas', pessoa._linha, { ultimo_acesso: new Date().toISOString(), pin_erros: '0' });
  return { token: token, pessoa: publica(pessoa, perfil) };
}

function sessaoDe(token) {
  if (!token || String(token).length !== 64) return null;
  const s = acharPor('sys_sessoes', 'token_hash', sha(String(token)));
  if (!s || s.ativa !== '1' || Number(s.expira) < agora()) return null;
  const p = acharPor('Pessoas', 'id', s.pessoa_id);
  if (!p || p.situacao !== 'ativa') return null;
  const pf = s.perfil_id ? garantirPerfis().filter(function (x) { return x.id === s.perfil_id; })[0] : null;
  if (s.perfil_id && !pf) return null; // perfil tirado da lista em Ajustes: perde o acesso na hora
  return { sessao: s, pessoa: p, perfil: pf };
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

function publica(p, perfil) {
  return { id: p.id, nome: perfil ? perfil.nome : p.nome, perfil: perfil ? perfil.nome : undefined, email: p.email, whatsapp: p.whatsapp, papel: p.papel, situacao: p.situacao, criado: p.criado, ultimo_acesso: p.ultimo_acesso };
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

function aviso(para, titulo, texto, tipo, ref) {
  // tipo: cadastro | acesso | seguranca | pix (comprovante para conferir) | orcamento | reserva ...
  inserir('sys_avisos', { id: 'A' + agora() + Math.floor(Math.random() * 1000), para: para, tipo: tipo || 'geral', titulo: titulo, texto: texto, criado: new Date().toISOString(), lido: '0', ref: ref || '' });
  if (para === 'equipe') {
    const destino = ajuste('email_avisos') || Session.getEffectiveUser().getEmail();
    if (destino) MailApp.sendEmail({ to: destino, subject: '[Amizo] ' + titulo, htmlBody: '<p>' + escapar(texto) + '</p><p><a href="' + ajuste('site_url') + 'entrar.html">Abrir o painel</a></p>', name: 'App Amizo' });
  }
  if (para === 'equipe') enviarPush(function (i, p) { return p && p.papel !== 'cliente'; }, titulo, texto, 'entrar.html');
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

function financeiroSS() {
  const id = PropertiesService.getScriptProperties().getProperty('FINANCEIRO_ID');
  if (!id) falha('O financeiro ainda não foi instalado. Rode a função instalar.');
  return SpreadsheetApp.openById(id);
}

function aba(nome) { return (ABAS_FIN[nome] ? financeiroSS() : planilha()).getSheetByName(nome); }
function cabecalho(nome) { return ABAS[nome] || ABAS_FIN[nome]; }
function celula(nome, k, v) {
  if ((NUMEROS[nome] || []).indexOf(k) >= 0 && v !== '' && v !== null && v !== undefined && !isNaN(Number(v))) return Number(v);
  return seguro(v);
}

function linhas(nome) {
  const v = aba(nome).getDataRange().getValues();
  const cab = v[0];
  const out = [];
  for (let i = 1; i < v.length; i++) {
    const o = { _linha: i + 1 };
    // em célula de formato texto a planilha guarda o apóstrofo de proteção junto: tira na leitura
    cab.forEach(function (k, j) { o[k] = v[i][j] === null || v[i][j] === undefined ? '' : String(v[i][j]).replace(/^'/, ''); });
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
  aba(nome).appendRow(cabecalho(nome).map(function (k) { return celula(nome, k, obj[k]); }));
}

function atualizar(nome, linha, mud) {
  const sh = aba(nome), cab = cabecalho(nome);
  const atual = sh.getRange(linha, 1, 1, cab.length).getValues()[0].map(function (x) { return typeof x === 'string' ? x.replace(/^'/, '') : x; });
  const nova = cab.map(function (k, j) { return celula(nome, k, k in mud ? mud[k] : atual[j]); });
  sh.getRange(linha, 1, 1, cab.length).setValues([nova]);
}

function ajuste(chave) {
  const a = acharPor('Ajustes', 'chave', chave);
  return a ? a.valor : '';
}

function setAjuste(chave, valor, explicacao) {
  const a = acharPor('Ajustes', 'chave', chave);
  if (a) atualizar('Ajustes', a._linha, { valor: valor });
  else aba('Ajustes').appendRow([seguro(chave), seguro(valor), explicacao || '']);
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

/* =========================== PREÇOS (editáveis no painel) =========================== */

function precosMapa() {
  const m = {};
  linhas('Precos').forEach(function (l) { m[l.chave] = l.chave === 'cupons' ? l.valor : Number(String(l.valor).replace(',', '.')); });
  return m;
}

function verPrecos() {
  return { ok: true, precos: precosMapa(), rotulos: linhas('Precos').map(function (l) { return { chave: l.chave, valor: l.valor, rotulo: l.rotulo }; }) };
}

function salvarPrecos(req, ctx) {
  const v = req.valores || {}, mud = [];
  linhas('Precos').forEach(function (l) {
    if (!(l.chave in v)) return;
    let novo = String(v[l.chave]).trim();
    if (l.chave === 'cupons') {
      novo = novo.toUpperCase().replace(/\s+/g, '');
      if (novo && !/^([A-Z0-9]+=\d{1,2})(,[A-Z0-9]+=\d{1,2})*$/.test(novo)) falha('Cupons no formato CODIGO=10, separados por vírgula.');
    } else {
      novo = novo.replace(',', '.');
      if (!/^\d+(\.\d{1,2})?$/.test(novo)) falha('Valor inválido em "' + l.rotulo + '".');
    }
    if (novo !== l.valor) { atualizar('Precos', l._linha, { valor: novo }); mud.push(l.chave + ': ' + l.valor + ' → ' + novo); }
  });
  if (mud.length) registrar(quem(ctx), 'mudou preços', mud.join('; '));
  return { ok: true, mudou: mud.length, precos: precosMapa() };
}

const TIPOS = { retrato: 'Retrato com atitude', posicionamento: 'Posicionamento profissional', moda: 'Moda & looks', evento: 'Eventos',
                boudoir: 'Boudoir', cena: 'Espetáculos & arte', marcas: 'Marcas & gastronomia' };

function calcularOrcamento(P, d) {
  const tipo = TIPOS[d.tipo] ? d.tipo : falha('Escolha o tipo de ensaio.');
  const ev = tipo === 'evento';
  const entrega = ev ? 'foto' : (['foto', 'video', 'ambos'].indexOf(d.entrega) >= 0 ? d.entrega : falha('Escolha foto, vídeo ou os dois.'));
  let h = Math.round(Number(d.horas) || 0);
  if (h < 1 || h > 12) falha('Duração inválida.');
  if (ev) h = Math.max(h, P.evento_min_horas);
  let sessao;
  if (ev) sessao = P.evento_hora * h;
  else if (entrega === 'foto') sessao = h === 1 ? P.foto_1h : P.foto_2h + P.foto_hora_extra * (h - 2);
  else if (entrega === 'video') sessao = P.video_hora * h;
  else sessao = P.ambos_hora * h;
  const km = Math.max(0, Math.min(1000, Number(d.km) || 0));
  const combustivel = r2(km * 2 / P.consumo_km_l * P.gasolina_litro);
  const extras = d.videoExtra ? P.video_extra : 0;
  let total = sessao + combustivel + extras, desconto = 0;
  const cupom = String(d.cupom || '').trim().toUpperCase();
  if (cupom) {
    const achado = String(P.cupons || '').split(',').map(function (x) { return x.split('='); }).filter(function (x) { return x[0] === cupom; })[0];
    if (!achado) falha('Código de desconto não encontrado.');
    desconto = r2(total * Number(achado[1]) / 100); total -= desconto;
  }
  return { tipo: tipo, entrega: entrega, horas: h, km: km, sessao: r2(sessao), combustivel: combustivel, extras: extras, desconto: desconto, total: r2(total) };
}
function r2(v) { return Math.round(v * 100) / 100; }

/* =========================== ENSAIOS E PIX (alternância entre os MEIs) =========================== */

function criarEnsaio(req, ctx) {
  const P = precosMapa(), c = calcularOrcamento(P, req);
  const cliente = ctx.pessoa;
  const recebedor = proximoRecebedor(true);
  const id = 'E' + Utilities.getUuid().slice(0, 6).toUpperCase();
  const e = { id: id, cliente_id: cliente.id, cliente: cliente.nome, email: cliente.email, tipo: c.tipo, entrega: c.entrega, horas: c.horas,
    data: limpo(req.data, 10), hora: limpo(req.hora, 5), cep: String(req.cep || '').replace(/\D/g, '').slice(0, 8), endereco: limpo(req.endereco, 160),
    km: c.km, valor_sessao: c.sessao, combustivel: c.combustivel, extras: c.extras, desconto: c.desconto, total: c.total, pago: 0,
    recebedor: recebedor, situacao: 'aguardando sinal', criado: new Date().toISOString(), etapa: 'reserva',
    bonus: primeiroContrato(cliente.id) ? '1' : '0',
    parceiros: (Array.isArray(req.parceiros) ? req.parceiros : []).map(String).filter(function (id) { return acharPor('Parceiros', 'id', id); }).slice(0, 5).join(',') };
  inserir('Ensaios', e);
  const sinal = r2(c.total * P.sinal_pct / 100), resto = r2(c.total - sinal);
  [['sinal', sinal], ['restante', resto]].forEach(function (pp) {
    if (pp[1] > 0) inserir('Lançamentos', { id: 'L' + Utilities.getUuid().slice(0, 8).toUpperCase(), data: '', tipo: 'ganho', situacao: 'previsto',
      categoria: 'Ensaio', descricao: TIPOS[c.tipo] + ' · ' + pp[0], valor: pp[1], conta: recebedor, ensaio_id: id, cliente: cliente.nome,
      parcela: pp[0], comprovante: '', registrado_por: 'app', criado: new Date().toISOString() });
  });
  registrar(cliente.email, 'criou ensaio', id + ' · R$ ' + c.total);
  aviso('equipe', 'Novo orçamento fechado', cliente.nome + ' · ' + TIPOS[c.tipo] + ' · R$ ' + c.total.toFixed(2) + ' · Pix para ' + recebedor + '.', 'orcamento', id);
  return { ok: true, ensaio: e, sinal: sinal, restante: resto, pix: contaPix(recebedor) };
}

function meusEnsaios(req, ctx) {
  const lan = linhas('Lançamentos');
  const meus = linhas('Ensaios').filter(function (e) { return e.cliente_id === ctx.pessoa.id; }).reverse();
  return { ok: true, ensaios: meus.map(function (e) {
    return { id: e.id, tipo: TIPOS[e.tipo], titulo: e.titulo, entrega: e.entrega, horas: e.horas, data: e.data, hora: e.hora, total: Number(e.total), pago: Number(e.pago),
      situacao: e.situacao, pix: contaPix(e.recebedor), etapa: e.etapa || 'reserva', prazo: e.prazo, bonus: e.bonus === '1', itens: lerItens(e.itens),
      parcelas: lan.filter(function (l) { return l.ensaio_id === e.id && l.situacao !== 'anulado'; })
        .map(function (l) { return { id: l.id, parcela: l.parcela, valor: Number(l.valor), situacao: l.situacao }; }) };
  }) };
}

function enviarComprovante(req, ctx) {
  const e = acharPor('Ensaios', 'id', String(req.ensaio_id || ''));
  if (!e || (e.cliente_id !== ctx.pessoa.id && ctx.pessoa.papel === 'cliente')) falha('Ensaio não encontrado.');
  const parcela = ['sinal', 'restante', 'extra'].indexOf(req.parcela) >= 0 ? req.parcela : falha('Escolha o que está pagando.');
  const arq = req.arquivo || {};
  if (!/^(image\/(jpeg|png|webp|heic)|application\/pdf)$/.test(arq.tipo || '')) falha('Envie uma foto ou PDF do comprovante.');
  const bytes = Utilities.base64Decode(String(arq.base64 || ''));
  if (!bytes.length || bytes.length > 8 * 1024 * 1024) falha('O arquivo precisa ter até 8 MB.');
  const nome = e.id + '_' + parcela + '_' + new Date().toISOString().slice(0, 10) + (arq.tipo === 'application/pdf' ? '.pdf' : '.jpg');
  const f = subpasta('Comprovantes').createFile(Utilities.newBlob(bytes, arq.tipo, nome));

  let l = linhas('Lançamentos').filter(function (x) { return x.ensaio_id === e.id && x.parcela === parcela && x.situacao === 'previsto'; })[0];
  if (l) atualizar('Lançamentos', l._linha, { situacao: 'a conferir', comprovante: f.getUrl() });
  else {
    const valor = r2(Number(req.valor) || 0);
    if (valor <= 0) falha('Informe o valor pago.');
    l = { id: 'L' + Utilities.getUuid().slice(0, 8).toUpperCase(), data: '', tipo: 'ganho', situacao: 'a conferir', categoria: parcela === 'extra' ? 'Fotos extras' : 'Ensaio',
      descricao: TIPOS[e.tipo] + ' · ' + parcela, valor: valor, conta: e.recebedor, ensaio_id: e.id, cliente: e.cliente, parcela: parcela,
      comprovante: f.getUrl(), registrado_por: quem(ctx), criado: new Date().toISOString() };
    inserir('Lançamentos', l);
  }
  const lan = acharPor('Lançamentos', 'id', l.id);
  aviso('equipe', 'Comprovante de Pix para conferir', e.cliente + ' enviou o ' + parcela + ' de R$ ' + Number(lan.valor).toFixed(2) + ' (Pix de ' + e.recebedor + ').', 'pix', l.id);
  return { ok: true, lancamento: l.id };
}

function listarComprovantes() {
  return { ok: true, comprovantes: linhas('Lançamentos').filter(function (l) { return l.situacao === 'a conferir'; }).map(function (l) {
    return { id: l.id, cliente: l.cliente, parcela: l.parcela, valor: Number(l.valor), conta: l.conta, ensaio_id: l.ensaio_id, comprovante: l.comprovante, criado: l.criado };
  }) };
}

function decidirComprovante(req, ctx) {
  const l = acharPor('Lançamentos', 'id', String(req.id || ''));
  if (!l || l.situacao !== 'a conferir') falha('Este comprovante já foi conferido.');
  const e = acharPor('Ensaios', 'id', l.ensaio_id);
  if (req.aprovar) {
    atualizar('Lançamentos', l._linha, { situacao: 'confirmado', data: hoje(), conferido_por: quem(ctx) });
    if (e) {
      const pago = r2(Number(e.pago) + Number(l.valor));
      const sit = pago >= Number(e.total) - 0.01 ? 'quitado' : (l.parcela === 'sinal' ? 'reservado' : e.situacao);
      atualizar('Ensaios', e._linha, { pago: pago, situacao: sit });
      if (sit === 'quitado' && e.liberado !== '1' && linhas('Entregas').some(function (x) { return x.ensaio_id === e.id && x.ativo === '1'; })) liberar(e, quem(ctx));
      MailApp.sendEmail({ to: e.email, subject: 'Pagamento confirmado · Amizo Produções', name: 'Amizo Produções',
        htmlBody: '<p>Olá, ' + escapar(e.cliente.split(' ')[0]) + '!</p><p>Confirmamos o seu Pix de <b>R$ ' + Number(l.valor).toFixed(2) + '</b> (' + l.parcela + ').' +
          (sit === 'reservado' ? ' Sua data está reservada.' : '') + (sit === 'quitado' ? ' Tudo pago: suas fotos serão liberadas no portal.' : '') + '</p>' +
          '<p><a href="' + ajuste('site_url') + 'entrar.html">Abrir o meu portal</a></p>' });
    }
    if (e) avisoCliente(e.cliente_id, 'Pagamento confirmado', 'Recebemos o seu Pix de R$ ' + Number(l.valor).toFixed(2) + '.' + (e.situacao !== 'quitado' && l.parcela === 'sinal' ? ' Sua data está reservada.' : ''));
    checarMei(l.conta);
  } else {
    const motivo = limpo(req.motivo, 200) || 'não conseguimos confirmar o Pix';
    atualizar('Lançamentos', l._linha, { situacao: l.parcela === 'extra' ? 'recusado' : 'previsto', comprovante: '', descricao: l.descricao + ' · recusado: ' + motivo, conferido_por: quem(ctx) });
    if (e) MailApp.sendEmail({ to: e.email, subject: 'Comprovante não confirmado · Amizo Produções', name: 'Amizo Produções',
      htmlBody: '<p>Olá, ' + escapar(e.cliente.split(' ')[0]) + '. Não conseguimos confirmar o seu comprovante: ' + escapar(motivo) + '.</p><p>Envie de novo pelo portal ou fale com a gente no WhatsApp.</p>' });
    if (e) avisoCliente(e.cliente_id, 'Comprovante não confirmado', motivo + '. Envie de novo pelo app.');
  }
  linhas('sys_avisos').forEach(function (a) { if (a.ref === l.id && a.lido !== '1') atualizar('sys_avisos', a._linha, { lido: '1' }); });
  registrar(quem(ctx), req.aprovar ? 'aprovou Pix' : 'recusou Pix', l.id + ' · R$ ' + l.valor);
  return { ok: true };
}

function listarEnsaios() {
  const ent = linhas('Entregas').filter(function (x) { return x.ativo === '1'; });
  return { ok: true, ensaios: linhas('Ensaios').reverse().map(function (e) {
    return { id: e.id, cliente: e.cliente, tipo: TIPOS[e.tipo] || e.tipo, data: e.data, hora: e.hora, total: Number(e.total), pago: Number(e.pago), recebedor: e.recebedor, situacao: e.situacao,
      origem: e.origem || 'site', liberado: e.liberado === '1', fotos: ent.filter(function (x) { return x.ensaio_id === e.id; }).length,
      titulo: e.titulo, etapa: e.etapa || 'reserva', prazo: e.prazo, bonus: e.bonus === '1', itens: lerItens(e.itens) };
  }) };
}

function proximoRecebedor(gravar) {
  const ultimo = ajuste('ultimo_recebedor') === 'alanna' ? 'alanna' : 'alan';
  let vez = ultimo === 'alanna' ? 'alan' : 'alanna';
  const outro = vez === 'alanna' ? 'alan' : 'alanna';
  const lim = limiteMei(), comp = function (c) { return totalAno(c, true); };
  if (comp(vez) >= lim && comp(outro) < comp(vez)) vez = outro; // perto do teto: manda para quem tem folga
  if (gravar) setAjuste('ultimo_recebedor', vez);
  return vez;
}

function limiteMei() { return Number(ajuste('teto_mei') || 81000) * Number(ajuste('alerta_mei_pct') || 80) / 100; }

function totalAno(conta, comPendentes) {
  const ano = hoje().slice(0, 4);
  return r2(linhas('Lançamentos').reduce(function (s, l) {
    if (l.tipo !== 'ganho' || l.conta !== conta) return s;
    const conf = l.situacao === 'confirmado' && l.data.slice(0, 4) === ano;
    const pend = comPendentes && (l.situacao === 'previsto' || l.situacao === 'a conferir');
    return conf || pend ? s + Number(l.valor) : s;
  }, 0));
}

function checarMei(conta) {
  if (conta !== 'alanna' && conta !== 'alan') return;
  const ano = hoje().slice(0, 4), total = totalAno(conta, false), teto = Number(ajuste('teto_mei') || 81000);
  const nome = conta === 'alanna' ? 'Alanna' : 'Alan';
  const marcar = function (chave, titulo, texto) {
    if (ajuste(chave) === '1') return;
    setAjuste(chave, '1', 'Aviso do MEI já enviado neste ano.');
    aviso('equipe', titulo, texto, 'mei', conta);
  };
  if (total >= teto) marcar('mei_teto_' + conta + '_' + ano, 'Teto do MEI atingido: ' + nome, 'O MEI de ' + nome + ' chegou a R$ ' + total.toFixed(2) + ' (teto R$ ' + teto.toFixed(2) + '). Os próximos Pix vão para a outra conta.');
  else if (total >= limiteMei()) marcar('mei_alerta_' + conta + '_' + ano, 'MEI de ' + nome + ' perto do teto', 'O MEI de ' + nome + ' está em R$ ' + total.toFixed(2) + ', ' + Math.round(total / teto * 100) + '% do teto de R$ ' + teto.toFixed(2) + '.');
}

/* =========================== FINANCEIRO =========================== */

function resumoFinanceiro(req) {
  const ano = String(req.ano || hoje().slice(0, 4)), mes = String(req.mes || hoje().slice(5, 7)).padStart(2, '0');
  const lan = linhas('Lançamentos').filter(function (l) { return l.situacao !== 'anulado'; });
  const soma = function (f) { return r2(lan.filter(f).reduce(function (s, l) { return s + Number(l.valor); }, 0)); };
  const noMes = function (l) { return l.data.slice(0, 7) === ano + '-' + mes; };
  const teto = Number(ajuste('teto_mei') || 81000);
  const mei = ['alanna', 'alan'].map(function (c) { const t = totalAno(c, false); return { conta: c, total: t, pct: Math.round(t / teto * 1000) / 10 }; });
  return { ok: true, ano: ano, mes: mes,
    mesAtual: {
      ganhos: soma(function (l) { return l.tipo === 'ganho' && l.situacao === 'confirmado' && noMes(l); }),
      investimentos: soma(function (l) { return l.tipo === 'investimento' && l.situacao === 'confirmado' && noMes(l); }),
      despesas: soma(function (l) { return l.tipo === 'despesa' && l.situacao === 'confirmado' && noMes(l); }),
    },
    ganhosAno: soma(function (l) { return l.tipo === 'ganho' && l.situacao === 'confirmado' && l.data.slice(0, 4) === ano; }),
    projecao: soma(function (l) { return l.tipo === 'ganho' && (l.situacao === 'previsto' || l.situacao === 'a conferir'); }),
    aConferir: lan.filter(function (l) { return l.situacao === 'a conferir'; }).length,
    mei: mei, teto: teto, alertaPct: Number(ajuste('alerta_mei_pct') || 80), proximo: proximoRecebedor(false),
    lancamentos: lan.slice(-150).reverse().map(function (l) {
      return { id: l.id, data: l.data, tipo: l.tipo, situacao: l.situacao, categoria: l.categoria, descricao: l.descricao, valor: Number(l.valor), conta: l.conta, cliente: l.cliente, comprovante: l.comprovante,
        por: l.registrado_por === 'app' ? '' : l.registrado_por, conferido: l.conferido_por };
    }) };
}

function lancar(req, ctx) {
  const tipo = ['ganho', 'investimento', 'despesa'].indexOf(req.tipo) >= 0 ? req.tipo : falha('Escolha ganho, investimento ou despesa.');
  const situacao = req.situacao === 'previsto' ? 'previsto' : 'confirmado';
  const valor = r2(Number(String(req.valor || '').replace(',', '.')));
  if (!(valor > 0)) falha('Valor inválido.');
  const conta = ['alanna', 'alan', 'amizo'].indexOf(req.conta) >= 0 ? req.conta : 'amizo';
  const data = /^\d{4}-\d{2}-\d{2}$/.test(String(req.data || '')) ? req.data : hoje();
  const descricao = limpo(req.descricao, 160);
  if (descricao.length < 2) falha('Descreva o lançamento.');
  const id = 'L' + Utilities.getUuid().slice(0, 8).toUpperCase();
  inserir('Lançamentos', { id: id, data: situacao === 'confirmado' ? data : '', tipo: tipo, situacao: situacao, categoria: limpo(req.categoria, 60) || tipo,
    descricao: descricao, valor: valor, conta: conta, ensaio_id: '', cliente: limpo(req.cliente, 80), parcela: '', comprovante: '',
    registrado_por: quem(ctx), criado: new Date().toISOString() });
  registrar(quem(ctx), 'lançou ' + tipo, id + ' · R$ ' + valor);
  if (tipo === 'ganho' && situacao === 'confirmado') checarMei(conta);
  return { ok: true, id: id };
}

function anularLancamento(req, ctx) {
  const l = acharPor('Lançamentos', 'id', String(req.id || ''));
  if (!l) falha('Lançamento não encontrado.');
  atualizar('Lançamentos', l._linha, { situacao: 'anulado' }); // nada é apagado: fica no histórico
  registrar(quem(ctx), 'anulou lançamento', l.id + ' · ' + l.descricao + ' · R$ ' + l.valor);
  return { ok: true };
}

function salvarMei(req, ctx) {
  const teto = Number(String(req.teto || '').replace(',', '.')), pct = Number(req.pct);
  if (!(teto > 0)) falha('Teto inválido.');
  if (!(pct >= 1 && pct <= 100)) falha('Porcentagem de 1 a 100.');
  setAjuste('teto_mei', String(teto)); setAjuste('alerta_mei_pct', String(pct));
  try { financeiroSS().getSheetByName('Resumo').getRange('B12').setValue(teto); } catch (e) {}
  registrar(quem(ctx), 'mudou teto do MEI', teto + ' · alerta ' + pct + '%');
  return { ok: true };
}

function montarResumo(sh) {
  const L = "'Lançamentos'!";
  const mes = '(LEFT(' + L + 'B2:B,4)=TO_TEXT(YEAR(TODAY())))*(MID(' + L + 'B2:B,6,2)=TEXT(MONTH(TODAY()),"00"))';
  const ano = '(LEFT(' + L + 'B2:B,4)=TO_TEXT(YEAR(TODAY())))';
  const tipo = function (t) { return '(' + L + 'C2:C="' + t + '")'; };
  const conf = '(' + L + 'D2:D="confirmado")';
  const soma = function (f) { return '=SUMPRODUCT(' + f + '*' + L + 'G2:G)'; };
  const linhasR = [
    ['Resumo financeiro · Amizo Produções', '', 'Alimentado pelo app. Não edite os lançamentos à mão: use o painel.'],
    ['', '', ''],
    ['Ganhos do mês', soma(tipo('ganho') + '*' + conf + '*' + mes), ''],
    ['Investimentos do mês', soma(tipo('investimento') + '*' + conf + '*' + mes), ''],
    ['Despesas do mês', soma(tipo('despesa') + '*' + conf + '*' + mes), ''],
    ['Saldo do mês', '=B3-B4-B5', ''],
    ['', '', ''],
    ['Ganhos no ano', soma(tipo('ganho') + '*' + conf + '*' + ano), ''],
    ['Investimentos no ano', soma(tipo('investimento') + '*' + conf + '*' + ano), ''],
    ['A receber (projeção)', soma(tipo('ganho') + '*((' + L + 'D2:D="previsto")+(' + L + 'D2:D="a conferir"))'), 'O que as clientes ainda não pagaram'],
    ['', '', ''],
    ['Teto do MEI (cada um)', Number(ajuste('teto_mei') || 81000), 'Muda pelo painel'],
    ['MEI Alanna no ano', soma(tipo('ganho') + '*' + conf + '*' + ano + '*(' + L + 'H2:H="alanna")'), '=IFERROR(B13/B12,0)'],
    ['MEI Alan no ano', soma(tipo('ganho') + '*' + conf + '*' + ano + '*(' + L + 'H2:H="alan")'), '=IFERROR(B14/B12,0)'],
  ];
  sh.getRange(1, 1, linhasR.length, 3).setValues(linhasR);
  sh.getRange(1, 1).setFontWeight('bold').setFontSize(14);
  sh.getRange(3, 2, 12, 1).setNumberFormat('"R$" #,##0.00');
  sh.getRange(13, 3, 2, 1).setNumberFormat('0%');
  sh.setColumnWidth(1, 220); sh.setColumnWidth(2, 140); sh.setColumnWidth(3, 320);
}

function subpasta(nome) {
  const it = DriveApp.getFolderById(PropertiesService.getScriptProperties().getProperty('PASTA_ID')).getFoldersByName(nome);
  return it.hasNext() ? it.next() : falha('Pasta ' + nome + ' não encontrada. Rode instalar.');
}

function hoje() { return Utilities.formatDate(new Date(), 'America/Sao_Paulo', 'yyyy-MM-dd'); }

/* =========================== PARCEIROS (estúdios, maquiadoras…) =========================== */

const TIPOS_PARCEIRO = { estudio: 'Estúdio', maquiadora: 'Maquiadora', associacao: 'Associação', outro: 'Parceiro' };

function parceiroPublico(p) {
  return { id: p.id, empresa: p.empresa, tipo: p.tipo, tipoNome: TIPOS_PARCEIRO[p.tipo] || 'Parceiro', site: p.site, whatsapp: p.whatsapp,
    instagram: p.instagram, cupom: p.cupom, desconto_pct: Number(p.desconto_pct) || 0, oferta: p.oferta, logo: p.logo, anuncio_home: p.anuncio_home === '1' };
}

function parceirosPublicos() {
  return { ok: true, parceiros: linhas('Parceiros').filter(function (p) { return p.ativo === '1'; }).map(parceiroPublico) };
}

function parceirosGestao() {
  return { ok: true, parceiros: linhas('Parceiros').reverse().map(function (p) {
    return Object.assign(parceiroPublico(p), { responsavel: p.responsavel, ativo: p.ativo === '1', criado: p.criado });
  }) };
}

function salvarParceiro(req, ctx) {
  const atual = req.id ? acharPor('Parceiros', 'id', String(req.id)) : null;
  if (req.id && !atual) falha('Parceiro não encontrado.');
  // só ligar/desligar
  if (atual && req.somenteAtivo !== undefined) {
    atualizar('Parceiros', atual._linha, { ativo: req.somenteAtivo ? '1' : '0', atualizado: new Date().toISOString() });
    registrar(quem(ctx), req.somenteAtivo ? 'ativou parceiro' : 'desativou parceiro', atual.empresa);
    return { ok: true };
  }
  const empresa = limpo(req.empresa, 80);
  if (empresa.length < 2) falha('Digite o nome da empresa.');
  const tipo = TIPOS_PARCEIRO[req.tipo] ? req.tipo : 'outro';
  let site = limpo(req.site, 160);
  if (site && !/^https?:\/\//i.test(site)) site = 'https://' + site;
  if (site && !/^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(site)) falha('Site inválido.');
  const zap = String(req.whatsapp || '').replace(/\D/g, '');
  if (zap && (zap.length < 10 || zap.length > 13)) falha('WhatsApp com DDD.');
  const insta = String(req.instagram || '').trim().replace(/^@/, '').replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/\/.*$/, '');
  if (insta && !/^[A-Za-z0-9._]{1,30}$/.test(insta)) falha('Instagram inválido.');
  const cupom = String(req.cupom || '').trim().toUpperCase().replace(/\s+/g, '');
  if (cupom && !/^[A-Z0-9]{3,20}$/.test(cupom)) falha('Cupom com 3 a 20 letras ou números.');
  if (cupom && linhas('Parceiros').some(function (p) { return p.cupom === cupom && (!atual || p.id !== atual.id); })) falha('Este cupom já é de outro parceiro.');
  const pct = cupom ? Number(String(req.desconto_pct || '').replace(',', '.')) : 0;
  if (cupom && !(pct > 0 && pct <= 90)) falha('Desconto de 1% a 90%.');

  let logo = atual ? atual.logo : '';
  const arq = req.logoArquivo;
  if (arq && arq.base64) {
    if (!/^image\/(jpeg|png|webp|svg\+xml)$/.test(arq.tipo || '')) falha('A logo precisa ser imagem (JPG, PNG, WEBP ou SVG).');
    const bytes = Utilities.base64Decode(String(arq.base64));
    if (bytes.length > 3 * 1024 * 1024) falha('A logo precisa ter até 3 MB.');
    const f = subpasta('Parceiros').createFile(Utilities.newBlob(bytes, arq.tipo, empresa.replace(/[^\w-]+/g, '_') + '_logo'));
    f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); // a logo aparece no site
    logo = 'https://drive.google.com/thumbnail?id=' + f.getId() + '&sz=w600';
  }
  const dados = { empresa: empresa, tipo: tipo, site: site, responsavel: limpo(req.responsavel, 80), whatsapp: zap, instagram: insta,
    cupom: cupom, desconto_pct: cupom ? String(pct) : '', oferta: limpo(req.oferta, 200), logo: logo,
    anuncio_home: req.anuncio_home === false ? '0' : '1', atualizado: new Date().toISOString() };
  if (atual) {
    atualizar('Parceiros', atual._linha, dados);
    registrar(quem(ctx), 'editou parceiro', empresa);
    return { ok: true, id: atual.id };
  }
  const id = 'PA' + Utilities.getUuid().slice(0, 6).toUpperCase();
  inserir('Parceiros', Object.assign({ id: id, ativo: '1', criado: new Date().toISOString() }, dados));
  registrar(quem(ctx), 'cadastrou parceiro', empresa + (cupom ? ' · ' + cupom + ' ' + pct + '%' : ''));
  aviso('equipe', 'Novo parceiro', empresa + ' (' + (TIPOS_PARCEIRO[tipo]) + ') já aparece no site.', 'parceiro', id);
  return { ok: true, id: id };
}

/* =========================== PORTFÓLIO E VÍDEOS (gerenciados pelo painel) =========================== */

const CATEGORIAS = { posicionamento: 'Posicionamento', moda: 'Moda & looks', eventos: 'Eventos', cena: 'Espetáculos & arte', gastronomia: 'Gastronomia' };

function semearPortfolio() {
  if (typeof PORTFOLIO_INICIAL === 'undefined' || linhas('Portfolio').length) return;
  const sh = aba('Portfolio'), cab = ABAS.Portfolio, agoraIso = new Date().toISOString();
  const ordemHero = typeof ABERTURA_INICIAL !== 'undefined' ? ABERTURA_INICIAL : [];
  const fotos = PORTFOLIO_INICIAL.map(function (x, i) {
    const o = { id: x[0], origem: 'site', categoria: x[1], titulo: x[2], tipo: x[3], full: 'img/full/' + x[0] + '.jpg', thumb: 'img/thumb/' + x[0] + '.jpg',
      w: x[4], h: x[5], ordem: (i + 1) * 10, ativo: '1', destaque: x[6] ? String(ordemHero.indexOf(x[0]) + 1 || 1) : '0', criado: agoraIso, por: 'site' };
    return cab.map(function (k) { return seguro(o[k]); });
  });
  sh.getRange(2, 1, fotos.length, cab.length).setValues(fotos);
  if (typeof VIDEOS_INICIAIS !== 'undefined' && !linhas('Videos').length) VIDEOS_INICIAIS.forEach(function (v, i) {
    inserir('Videos', { id: v[0], origem: 'site', ref: 'video/' + v[0] + '.mp4', poster: 'video/' + v[0] + '.jpg', titulo: v[1], descricao: v[2],
      vertical: v[3] ? '1' : '0', ordem: (i + 1) * 10, ativo: '1', criado: agoraIso, por: 'site' });
  });
  limparCachePortfolio();
}

function fotoPublica(x) {
  return { id: x.id, f: x.full, t: x.thumb, cat: x.categoria, title: x.titulo, kind: x.tipo, tall: Number(x.h) > Number(x.w), destaque: Number(x.destaque) || 0 };
}
function videoPublico(v) {
  return { id: v.id, origem: v.origem, ref: v.ref, poster: v.poster, title: v.titulo, kind: v.descricao, vertical: v.vertical === '1' };
}
const porOrdem = function (a, b) { return Number(a.ordem) - Number(b.ordem); };

function portfolioPublico() {
  const cache = CacheService.getScriptCache(), salvo = cache.get('portfolio');
  if (salvo) return JSON.parse(salvo);
  const fotos = linhas('Portfolio').filter(function (x) { return x.ativo === '1'; }).sort(porOrdem).map(fotoPublica);
  const res = { ok: true, categorias: CATEGORIAS, fotos: fotos,
    abertura: fotos.filter(function (x) { return x.destaque; }).sort(function (a, b) { return a.destaque - b.destaque; }),
    videos: linhas('Videos').filter(function (v) { return v.ativo === '1'; }).sort(porOrdem).map(videoPublico) };
  try { cache.put('portfolio', JSON.stringify(res), 300); } catch (e) {}
  return res;
}
function limparCachePortfolio() { try { CacheService.getScriptCache().remove('portfolio'); } catch (e) {} }

function portfolioGestao() {
  return { ok: true, categorias: CATEGORIAS,
    fotos: linhas('Portfolio').sort(porOrdem).map(function (x) { return Object.assign(fotoPublica(x), { ativo: x.ativo === '1', origem: x.origem, por: x.por }); }),
    videos: linhas('Videos').sort(porOrdem).map(function (v) { return Object.assign(videoPublico(v), { ativo: v.ativo === '1', por: v.por }); }) };
}

function arquivoPublico(b64, mime, nome, limiteMB) {
  const bytes = Utilities.base64Decode(String(b64 || ''));
  if (!bytes.length) falha('Arquivo vazio.');
  if (bytes.length > limiteMB * 1024 * 1024) falha('O arquivo precisa ter até ' + limiteMB + ' MB.');
  const f = subpasta('Portfólio').createFile(Utilities.newBlob(bytes, mime, nome));
  f.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); // aparece no site
  return f;
}

function adicionarFoto(req, ctx) {
  const cat = CATEGORIAS[req.categoria] ? req.categoria : falha('Escolha a categoria.');
  const titulo = limpo(req.titulo, 80) || falha('Dê um título à foto (ex.: nome do ensaio).');
  const w = Math.round(Number(req.w)), h = Math.round(Number(req.h));
  if (!(w > 0 && h > 0)) falha('Foto inválida.');
  const id = 'F' + Utilities.getUuid().slice(0, 8).toUpperCase();
  const full = arquivoPublico((req.full || {}).base64, 'image/jpeg', id + '.jpg', 8);
  const thumb = arquivoPublico((req.thumb || {}).base64, 'image/jpeg', id + '-t.jpg', 3);
  const mesma = linhas('Portfolio').filter(function (x) { return x.categoria === cat; });
  const ordem = mesma.length ? Math.max.apply(null, mesma.map(function (x) { return Number(x.ordem); })) + 1 : linhas('Portfolio').length * 10 + 10;
  inserir('Portfolio', { id: id, origem: 'drive', categoria: cat, titulo: titulo, tipo: limpo(req.tipo, 80), w: w, h: h, ordem: ordem, ativo: '1',
    full: 'https://drive.google.com/thumbnail?id=' + full.getId() + '&sz=w2000', thumb: 'https://drive.google.com/thumbnail?id=' + thumb.getId() + '&sz=w900',
    destaque: req.destaque ? String(proximoDestaque()) : '0', criado: new Date().toISOString(), por: quem(ctx) });
  limparCachePortfolio();
  registrar(quem(ctx), 'adicionou foto', titulo + ' · ' + cat);
  return { ok: true, id: id };
}

function proximoDestaque() {
  return linhas('Portfolio').reduce(function (m, x) { return Math.max(m, Number(x.destaque) || 0); }, 0) + 1;
}

function editarFoto(req, ctx) {
  const x = acharPor('Portfolio', 'id', String(req.id || ''));
  if (!x) falha('Foto não encontrada.');
  const mud = {};
  if (req.categoria !== undefined) mud.categoria = CATEGORIAS[req.categoria] ? req.categoria : falha('Categoria inválida.');
  if (req.titulo !== undefined) mud.titulo = limpo(req.titulo, 80) || falha('Título vazio.');
  if (req.tipo !== undefined) mud.tipo = limpo(req.tipo, 80);
  if (req.ativo !== undefined) mud.ativo = req.ativo ? '1' : '0';
  if (req.destaque !== undefined) mud.destaque = req.destaque ? String(proximoDestaque()) : '0';
  if (req.mover === 'cima' || req.mover === 'baixo') {
    const lista = linhas('Portfolio').sort(porOrdem), i = lista.findIndex(function (y) { return y.id === x.id; });
    const j = req.mover === 'cima' ? i - 1 : i + 1;
    if (j >= 0 && j < lista.length) { atualizar('Portfolio', lista[j]._linha, { ordem: x.ordem }); mud.ordem = lista[j].ordem; }
  }
  atualizar('Portfolio', x._linha, mud);
  limparCachePortfolio();
  registrar(quem(ctx), 'editou foto', x.titulo + ' ' + JSON.stringify(mud));
  return { ok: true };
}

function adicionarVideo(req, ctx) {
  const titulo = limpo(req.titulo, 80) || falha('Dê um título ao vídeo.');
  let origem, ref, poster = '';
  const url = String(req.url || '').trim();
  if (url) {
    let m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|shorts\/|embed\/))([\w-]{11})/);
    if (m) { origem = 'youtube'; ref = m[1]; poster = 'https://i.ytimg.com/vi/' + m[1] + '/hqdefault.jpg'; }
    else if ((m = url.match(/^https:\/\/(www\.)?instagram\.com\/(reel|p|tv)\/[\w-]+/))) { origem = 'instagram'; ref = m[0] + '/'; }
    else if ((m = url.match(/drive\.google\.com\/file\/d\/([\w-]+)/))) { origem = 'drive'; ref = m[1]; }
    else falha('Cole um link do YouTube, do Instagram ou do Google Drive.');
  } else {
    const arq = req.arquivo || {};
    if (!/^video\/(mp4|quicktime|webm)$/.test(arq.tipo || '')) falha('Envie um vídeo MP4 ou MOV, ou cole um link.');
    const f = arquivoPublico(arq.base64, arq.tipo, 'video-' + Utilities.getUuid().slice(0, 6) + (arq.tipo === 'video/mp4' ? '.mp4' : '.mov'), 25);
    origem = 'drive'; ref = f.getId();
    if (req.capa && req.capa.base64) poster = 'https://drive.google.com/thumbnail?id=' + arquivoPublico(req.capa.base64, 'image/jpeg', 'capa-' + f.getId() + '.jpg', 3).getId() + '&sz=w900';
  }
  const id = 'V' + Utilities.getUuid().slice(0, 8).toUpperCase();
  inserir('Videos', { id: id, origem: origem, ref: ref, poster: poster, titulo: titulo, descricao: limpo(req.descricao, 120), vertical: req.vertical ? '1' : '0',
    ordem: linhas('Videos').length * 10 + 10, ativo: '1', criado: new Date().toISOString(), por: quem(ctx) });
  limparCachePortfolio();
  registrar(quem(ctx), 'adicionou vídeo', titulo + ' · ' + origem);
  return { ok: true, id: id };
}

function editarVideo(req, ctx) {
  const v = acharPor('Videos', 'id', String(req.id || ''));
  if (!v) falha('Vídeo não encontrado.');
  const mud = {};
  if (req.titulo !== undefined) mud.titulo = limpo(req.titulo, 80) || falha('Título vazio.');
  if (req.descricao !== undefined) mud.descricao = limpo(req.descricao, 120);
  if (req.ativo !== undefined) mud.ativo = req.ativo ? '1' : '0';
  if (req.mover === 'cima' || req.mover === 'baixo') {
    const lista = linhas('Videos').sort(porOrdem), i = lista.findIndex(function (y) { return y.id === v.id; });
    const j = req.mover === 'cima' ? i - 1 : i + 1;
    if (j >= 0 && j < lista.length) { atualizar('Videos', lista[j]._linha, { ordem: v.ordem }); mud.ordem = lista[j].ordem; }
  }
  atualizar('Videos', v._linha, mud);
  limparCachePortfolio();
  registrar(quem(ctx), 'editou vídeo', v.titulo + ' ' + JSON.stringify(mud));
  return { ok: true };
}

/* =========================== AVISOS NO CELULAR (Web Push) =========================== */
// O Google decide quem avisar; o "carteiro" no Cloudflare (app/functions/api/push.js) criptografa e entrega.
// Segredos (arquivo local google/segredos/Segredos.gs, nunca no GitHub): PUSH_URL e PUSH_TOKEN.

function salvarInscricao(req, ctx) {
  const sub = req.sub || {}, keys = sub.keys || {};
  if (!/^https:\/\/[^\s]+$/.test(String(sub.endpoint || '')) || !keys.p256dh || !keys.auth) falha('Inscrição inválida.');
  const dados = { endpoint: sub.endpoint, p256dh: String(keys.p256dh).slice(0, 200), auth: String(keys.auth).slice(0, 60), pessoa_id: ctx.pessoa.id,
    perfil: ctx.perfil ? ctx.perfil.nome : '', criado: new Date().toISOString(), ativo: '1', ultimo_status: '' };
  const atual = acharPor('sys_inscricoes', 'endpoint', sub.endpoint);
  if (atual) atualizar('sys_inscricoes', atual._linha, dados); else inserir('sys_inscricoes', dados);
  registrar(quem(ctx), 'ativou avisos', '');
  return { ok: true };
}

function removerInscricao(req, ctx) {
  const atual = acharPor('sys_inscricoes', 'endpoint', String((req.sub || {}).endpoint || req.endpoint || ''));
  if (atual && atual.pessoa_id === ctx.pessoa.id) atualizar('sys_inscricoes', atual._linha, { ativo: '0' });
  return { ok: true };
}

function enviarPush(filtro, titulo, texto, url) {
  try {
    const cfg = typeof SEGREDOS !== 'undefined' ? SEGREDOS : {};
    if (!cfg.PUSH_URL || !cfg.PUSH_TOKEN) return;
    const pessoas = {};
    linhas('Pessoas').forEach(function (p) { pessoas[p.id] = p; });
    const subs = linhas('sys_inscricoes').filter(function (i) { return i.ativo === '1' && filtro(i, pessoas[i.pessoa_id]); });
    if (!subs.length) return;
    const resp = UrlFetchApp.fetch(cfg.PUSH_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { 'x-push-token': cfg.PUSH_TOKEN },
      payload: JSON.stringify({ titulo: titulo, texto: texto, url: url || 'entrar.html',
        subs: subs.map(function (i) { return { endpoint: i.endpoint, p256dh: i.p256dh, auth: i.auth }; }) }) });
    const res = JSON.parse(resp.getContentText() || '{}');
    (res.resultados || []).forEach(function (x) {
      const i = subs.filter(function (s) { return s.endpoint === x.endpoint; })[0];
      if (!i) return;
      const mud = { ultimo_status: String(x.status) };
      if (x.status === 404 || x.status === 410) mud.ativo = '0'; // aparelho desinstalou ou trocou: desliga
      atualizar('sys_inscricoes', i._linha, mud);
    });
  } catch (e) { console.error('push', e); } // aviso no celular nunca quebra a ação principal
}

function avisoCliente(pessoaId, titulo, texto) {
  enviarPush(function (i) { return i.pessoa_id === pessoaId; }, titulo, texto, 'entrar.html');
}

/** Rode no editor uma vez: autoriza o envio de avisos e manda um aviso de teste para a equipe. */
function testarAvisos() {
  enviarPush(function (i, p) { return p && p.papel !== 'cliente'; }, 'Avisos da Amizo funcionando ✓', 'Este é um aviso de teste do painel.', 'entrar.html');
  return 'Aviso de teste enviado para os aparelhos da equipe que ativaram os avisos.';
}

/* =========================== ENTREGA DAS FOTOS (portal da cliente) =========================== */
// Fotos ficam numa pasta PRIVADA do Drive por ensaio (Clientes/<cliente> · <ensaio>). Nada é público:
// a cliente vê pelo app, logada, e o servidor confere se a foto é dela antes de mandar.

function criarEnsaioManual(req, ctx) {
  const cli = acharPor('Pessoas', 'id', String(req.cliente_id || ''));
  if (!cli || cli.papel !== 'cliente') falha('Escolha a cliente (cadastre em Pessoas antes).');
  const tipo = TIPOS[req.tipo] ? req.tipo : falha('Escolha o tipo de ensaio.');
  const total = r2(Number(String(req.total || '0').replace(',', '.')) || 0), pago = r2(Number(String(req.pago || '0').replace(',', '.')) || 0);
  if (total < 0 || pago < 0 || pago > total + 0.01) falha('Confira o valor total e o valor pago.');
  const conta = ['alanna', 'alan'].indexOf(req.recebedor) >= 0 ? req.recebedor : proximoRecebedor(true);
  const id = 'E' + Utilities.getUuid().slice(0, 6).toUpperCase();
  const quitado = total === 0 || pago >= total - 0.01;
  const bonus = primeiroContrato(cli.id) ? '1' : '0';
  inserir('Ensaios', { id: id, cliente_id: cli.id, cliente: cli.nome, email: cli.email, tipo: tipo, entrega: 'foto', horas: '', data: limpo(req.data, 10), hora: '',
    cep: '', endereco: '', km: 0, valor_sessao: total, combustivel: 0, extras: 0, desconto: 0, total: total, pago: pago, recebedor: conta,
    situacao: quitado ? 'quitado' : (pago > 0 ? 'reservado' : 'aguardando sinal'), criado: new Date().toISOString(), parceiros: '',
    origem: 'manual', liberado: '0', pasta_id: '', titulo: limpo(req.titulo, 80), itens: '', etapa: pago > 0 ? 'captacao' : 'reserva', prazo: limpo(req.prazo, 10), bonus: bonus });
  const lanc = function (valor, sit, parc) {
    if (valor > 0) inserir('Lançamentos', { id: 'L' + Utilities.getUuid().slice(0, 8).toUpperCase(), data: sit === 'confirmado' ? (limpo(req.data, 10) || hoje()) : '',
      tipo: 'ganho', situacao: sit, categoria: 'Ensaio', descricao: TIPOS[tipo] + ' · ' + parc + ' (fora do site)', valor: valor, conta: conta, ensaio_id: id,
      cliente: cli.nome, parcela: parc, comprovante: '', registrado_por: quem(ctx), criado: new Date().toISOString() });
  };
  if (req.lancarFinanceiro !== false) { lanc(pago, 'confirmado', pago >= total - 0.01 ? 'total' : 'sinal'); lanc(r2(total - pago), 'previsto', 'restante'); }
  if (pago > 0 && req.lancarFinanceiro !== false) checarMei(conta);
  registrar(quem(ctx), 'criou ensaio manual', id + ' · ' + cli.nome);
  return { ok: true, id: id };
}

function pastaDoEnsaio(e) {
  if (e.pasta_id) { try { return DriveApp.getFolderById(e.pasta_id); } catch (x) {} }
  const p = subpasta('Clientes').createFolder(e.cliente + ' · ' + (TIPOS[e.tipo] || e.tipo) + ' · ' + e.id);
  atualizar('Ensaios', e._linha, { pasta_id: p.getId() });
  return p;
}

function adicionarEntrega(req, ctx) {
  const e = acharPor('Ensaios', 'id', String(req.ensaio_id || ''));
  if (!e) falha('Ensaio não encontrado.');
  const w = Math.round(Number(req.w)), h = Math.round(Number(req.h));
  if (!(w > 0 && h > 0)) falha('Foto inválida.');
  const pasta = pastaDoEnsaio(e), nome = limpo(req.nome, 80) || ('foto-' + Date.now() + '.jpg');
  const guardar = function (b64, mime, n, mb) {
    const bytes = Utilities.base64Decode(String(b64 || ''));
    if (!bytes.length || bytes.length > mb * 1024 * 1024) falha('Cada foto precisa ter até ' + mb + ' MB.');
    return pasta.createFile(Utilities.newBlob(bytes, mime, n)); // privada: sem compartilhamento
  };
  const full = guardar((req.full || {}).base64, 'image/jpeg', nome, 20);
  const thumb = guardar((req.thumb || {}).base64, 'image/jpeg', 'previa-' + nome, 2);
  inserir('Entregas', { id: 'G' + Utilities.getUuid().slice(0, 8).toUpperCase(), ensaio_id: e.id, cliente_id: e.cliente_id, nome: nome, full_id: full.getId(),
    thumb_id: thumb.getId(), w: w, h: h, ordem: linhas('Entregas').length + 1, ativo: '1', criado: new Date().toISOString(), por: quem(ctx),
    grupo: limpo(req.grupo, 60), tipo: 'foto', link: '' });
  // ensaio já pago (ou sem cobrança): libera sozinho
  const atual = acharPor('Ensaios', 'id', e.id);
  if (atual.liberado !== '1' && Number(atual.pago) >= Number(atual.total) - 0.01) liberar(atual, quem(ctx), true);
  return { ok: true };
}

function removerEntrega(req, ctx) {
  const x = acharPor('Entregas', 'id', String(req.id || ''));
  if (!x) falha('Foto não encontrada.');
  atualizar('Entregas', x._linha, { ativo: '0' });
  registrar(quem(ctx), 'tirou foto da entrega', x.nome);
  return { ok: true };
}

function liberar(e, autor, silencioso) {
  atualizar('Ensaios', e._linha, { liberado: '1' });
  registrar(autor, 'liberou fotos', e.id + ' · ' + e.cliente);
  if (silencioso) return; // avisa uma vez só, quando a equipe toca em "Avisar a cliente" ou o pagamento quita
  avisarFotosProntas(e);
}

function avisarFotosProntas(e) {
  MailApp.sendEmail({ to: e.email, subject: 'Suas fotos chegaram · Amizo Produções', name: 'Amizo Produções',
    htmlBody: '<div style="font-family:Arial,sans-serif;font-size:16px;color:#1A1714"><p>Olá, ' + escapar(e.cliente.split(' ')[0]) + '!</p>' +
      '<p>As fotos do seu ensaio estão prontas. Entre no app com o seu e-mail para ver e baixar em alta.</p>' +
      '<p><a href="' + ajuste('site_url') + 'entrar.html">Ver minhas fotos</a></p></div>' });
  avisoCliente(e.cliente_id, 'Suas fotos chegaram ✨', 'As fotos do seu ensaio estão prontas para baixar.');
}

function liberarEntrega(req, ctx) {
  const e = acharPor('Ensaios', 'id', String(req.ensaio_id || ''));
  if (!e) falha('Ensaio não encontrado.');
  if (req.bloquear) { atualizar('Ensaios', e._linha, { liberado: '0' }); registrar(quem(ctx), 'bloqueou fotos', e.id); return { ok: true }; }
  if (!linhas('Entregas').some(function (x) { return x.ensaio_id === e.id && x.ativo === '1'; })) falha('Envie as fotos antes de liberar.');
  if (e.liberado === '1') { avisarFotosProntas(e); return { ok: true, avisada: true }; }
  liberar(e, quem(ctx));
  return { ok: true };
}

function entregaGestao(req) {
  const e = acharPor('Ensaios', 'id', String(req.ensaio_id || ''));
  if (!e) falha('Ensaio não encontrado.');
  return { ok: true, liberado: e.liberado === '1', grupos: lerItens(e.itens).map(function (i) { return i.nome; }),
    fotos: linhas('Entregas').filter(function (x) { return x.ensaio_id === e.id && x.ativo === '1'; })
    .map(function (x) { return { id: x.id, nome: x.nome, w: Number(x.w), h: Number(x.h), grupo: x.grupo, tipo: x.tipo || 'foto' }; }) };
}

function minhasFotos(req, ctx) {
  const ent = linhas('Entregas').filter(function (x) { return x.ativo === '1'; });
  return { ok: true, ensaios: linhas('Ensaios').filter(function (e) { return e.cliente_id === ctx.pessoa.id; }).reverse().map(function (e) {
    const f = ent.filter(function (x) { return x.ensaio_id === e.id; });
    const lib = e.liberado === '1';
    return { id: e.id, tipo: e.titulo || TIPOS[e.tipo] || e.tipo, data: e.data, liberado: lib, falta: r2(Math.max(0, Number(e.total) - Number(e.pago))),
      fotos: f.filter(function (x) { return (x.tipo || 'foto') === 'foto'; }).map(function (x) { return { id: x.id, nome: x.nome, w: Number(x.w), h: Number(x.h), grupo: x.grupo }; }),
      videos: f.filter(function (x) { return x.tipo === 'video'; }).map(function (x) { return { id: x.id, nome: x.nome, grupo: x.grupo, link: lib ? x.link : '' }; }) };
  }).filter(function (e) { return e.fotos.length || e.videos.length; }) };
}

function arquivoFoto(req, ctx) {
  const x = acharPor('Entregas', 'id', String(req.id || ''));
  if (!x || x.ativo !== '1') falha('Foto não encontrada.');
  const equipe = ctx.pessoa.papel !== 'cliente';
  if (!equipe && x.cliente_id !== ctx.pessoa.id) falha('Foto não encontrada.');
  const e = acharPor('Ensaios', 'id', x.ensaio_id);
  const grande = req.tamanho === 'full';
  if (grande && !equipe && (!e || e.liberado !== '1')) falha('As fotos em alta são liberadas depois do pagamento.');
  const blob = DriveApp.getFileById(grande ? x.full_id : x.thumb_id).getBlob();
  return { ok: true, nome: x.nome, tipo: 'image/jpeg', base64: Utilities.base64Encode(blob.getBytes()) };
}

/* ---------- andamento, itens e bônus de primeiro contrato ---------- */

const ETAPAS = ['reserva', 'captacao', 'edicao', 'entregue'];

function lerItens(t) { try { const a = JSON.parse(t || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }

// Bônus de primeiro contrato: fotos extras liberadas de graça para cliente nova.
function primeiroContrato(pessoaId) { return !linhas('Ensaios').some(function (e) { return e.cliente_id === pessoaId; }); }

function editarEnsaio(req, ctx) {
  const e = acharPor('Ensaios', 'id', String(req.id || ''));
  if (!e) falha('Ensaio não encontrado.');
  const mud = {};
  if (req.etapa !== undefined) mud.etapa = ETAPAS.indexOf(req.etapa) >= 0 ? req.etapa : falha('Etapa inválida.');
  if (req.prazo !== undefined) mud.prazo = /^(\d{4}-\d{2}-\d{2})?$/.test(String(req.prazo)) ? String(req.prazo) : falha('Prazo inválido.');
  if (req.bonus !== undefined) mud.bonus = req.bonus ? '1' : '0';
  if (req.titulo !== undefined) mud.titulo = limpo(req.titulo, 80);
  atualizar('Ensaios', e._linha, mud);
  if (mud.etapa && mud.etapa !== e.etapa) {
    const nomes = { captacao: 'Captação feita', edicao: 'Suas fotos estão em edição', entregue: 'Entrega concluída' };
    if (nomes[mud.etapa]) avisoCliente(e.cliente_id, nomes[mud.etapa], (e.titulo || TIPOS[e.tipo] || '') + (mud.etapa === 'edicao' && e.prazo ? ' · entrega até ' + e.prazo.split('-').reverse().join('/') : ''));
  }
  registrar(quem(ctx), 'editou ensaio', e.id + ' ' + JSON.stringify(mud));
  return { ok: true };
}

function adicionarVideoEntrega(req, ctx) {
  const e = acharPor('Ensaios', 'id', String(req.ensaio_id || ''));
  if (!e) falha('Ensaio não encontrado.');
  const link = String(req.link || '').trim();
  if (!/^https:\/\/(drive\.google\.com|youtu\.be|(www\.)?youtube\.com|we\.tl|wetransfer\.com)\//.test(link)) falha('Cole o link do vídeo (Google Drive, YouTube ou WeTransfer).');
  inserir('Entregas', { id: 'G' + Utilities.getUuid().slice(0, 8).toUpperCase(), ensaio_id: e.id, cliente_id: e.cliente_id, nome: limpo(req.nome, 80) || 'Vídeo',
    full_id: '', thumb_id: '', w: 0, h: 0, ordem: linhas('Entregas').length + 1, ativo: '1', criado: new Date().toISOString(), por: quem(ctx),
    grupo: limpo(req.grupo, 60), tipo: 'video', link: link });
  registrar(quem(ctx), 'adicionou vídeo da entrega', e.id);
  return { ok: true };
}

/* ---------- clientes de antes do site (dados no arquivo local de segredos, nunca no GitHub) ---------- */
function importarPendentes() {
  if (typeof IMPORTACOES === 'undefined') return;
  const props = PropertiesService.getScriptProperties();
  IMPORTACOES.forEach(function (imp) {
    if (props.getProperty('IMPORT_' + imp.chave)) return;
    const p = imp.pessoa, email = emailValido(p.email);
    let pessoa = acharPor('Pessoas', 'email', email);
    if (!pessoa) {
      inserir('Pessoas', { id: 'P' + Utilities.getUuid().slice(0, 8).toUpperCase(), nome: limpo(p.nome, 80), email: email, whatsapp: String(p.whatsapp || '').replace(/\D/g, ''),
        papel: 'cliente', situacao: 'ativa', pin_hash: '', pin_sal: '', pin_erros: '0', criado: new Date().toISOString(), ultimo_acesso: '' });
      pessoa = acharPor('Pessoas', 'email', email);
    }
    const en = imp.ensaio, id = 'E' + Utilities.getUuid().slice(0, 6).toUpperCase();
    const bonus = en.bonus !== undefined ? (en.bonus ? '1' : '0') : (primeiroContrato(pessoa.id) ? '1' : '0');
    inserir('Ensaios', { id: id, cliente_id: pessoa.id, cliente: pessoa.nome, email: pessoa.email, tipo: en.tipo, entrega: en.entrega || 'ambos', horas: '', data: en.data || '',
      hora: '', cep: '', endereco: '', km: 0, valor_sessao: en.total, combustivel: 0, extras: 0, desconto: 0, total: en.total, pago: en.pago, recebedor: en.recebedor,
      situacao: en.pago >= en.total ? 'quitado' : (en.pago > 0 ? 'reservado' : 'aguardando sinal'), criado: new Date().toISOString(), parceiros: '',
      origem: 'manual', liberado: '0', pasta_id: '', titulo: en.titulo || '', itens: JSON.stringify(en.itens || []), etapa: en.etapa || 'reserva', prazo: en.prazo || '', bonus: bonus });
    const lanc = function (valor, sit, parc, conta) {
      if (valor > 0) inserir('Lançamentos', { id: 'L' + Utilities.getUuid().slice(0, 8).toUpperCase(), data: sit === 'confirmado' ? (en.dataSinal || hoje()) : '', tipo: 'ganho',
        situacao: sit, categoria: 'Ensaio', descricao: (en.titulo || TIPOS[en.tipo]) + ' · ' + parc, valor: valor, conta: conta, ensaio_id: id, cliente: pessoa.nome,
        parcela: parc, comprovante: '', registrado_por: 'importação', criado: new Date().toISOString() });
    };
    lanc(en.pago, 'confirmado', 'sinal', en.contaSinal || en.recebedor);
    lanc(r2(en.total - en.pago), 'previsto', 'restante', en.recebedor);
    props.setProperty('IMPORT_' + imp.chave, id);
    registrar('importação', 'cliente de antes do site', pessoa.nome + ' · ' + id);
  });
}
