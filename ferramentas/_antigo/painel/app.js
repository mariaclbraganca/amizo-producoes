/* Painel do site — Alan Amizo */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let S = null;            // último estado do servidor
let lastContent = "";    // para só redesenhar quando algo mudar
let currentCat = null;
let version = Date.now(); // invalida miniaturas quando o processamento termina
let wasBusy = null;
let configFilled = false;

/* ---------------- comunicação ---------------- */
async function api(action, data = {}) {
  const r = await fetch(`/api/${action}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Algo deu errado.");
  return j;
}
function uploadFile(file, params, onProgress) {
  return new Promise((resolve, reject) => {
    const q = new URLSearchParams({ ...params, name: file.name });
    const x = new XMLHttpRequest();
    x.open("POST", `/api/upload?${q}`);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress?.(e.loaded / e.total);
    x.onload = () => {
      let j = {};
      try { j = JSON.parse(x.responseText); } catch {}
      x.status === 200 ? resolve(j) : reject(new Error(j.error || "Falha no envio."));
    };
    x.onerror = () => reject(new Error("O painel parece fechado. Abra o PAINEL DO SITE de novo."));
    x.send(file);
  });
}
async function refresh() {
  try {
    const r = await fetch("/api/state");
    S = await r.json();
  } catch {
    setStatus("error", "Painel desconectado — abra o PAINEL DO SITE de novo.");
    return;
  }
  const st = S.status;
  if (wasBusy && !st.busy) {
    version = Date.now();
    lastContent = "";
    if (wasBusy === "publicando") {
      st.error ? showAlert(st.error) : showAlert(`✅ Site publicado! Veja em <a href="${esc(S.config.endereco)}" target="_blank">${esc(S.config.endereco)}</a>`, true);
    }
  }
  wasBusy = st.busy;
  renderStatus();
  const content = JSON.stringify([S.categories, S.videos, S.destaques, S.config]);
  if (content !== lastContent) {
    lastContent = content;
    render();
  }
  $("#log").textContent = st.log.join("\n");
}
setInterval(refresh, 2000);

/* ---------------- avisos ---------------- */
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("is-on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("is-on"), 2600);
}
function showAlert(html, ok = false) {
  const a = $("#alert");
  a.innerHTML = html + ' <button class="btn btn-ghost" style="min-height:30px;padding:4px 10px;margin-left:10px" onclick="this.parentElement.hidden=true">OK</button>';
  a.classList.toggle("is-ok", ok);
  a.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function setStatus(kind, text) {
  const s = $("#status");
  s.className = "status" + (kind ? ` is-${kind}` : "");
  $("#statusText").textContent = text;
}
function renderStatus() {
  const st = S.status;
  const busyText = { processando: "Processando fotos e vídeos… (pode continuar usando)", publicando: "Publicando o site…", conectando: "Aguardando você entrar no Cloudflare (no navegador)…" };
  if (st.busy || st.dirty) setStatus("busy", busyText[st.busy] || "Processando…");
  else if (st.error) setStatus("error", st.error);
  else setStatus("", "Tudo salvo. Clique em “Publicar no site” para colocar no ar.");
  $("#publishBtn").disabled = st.busy === "publicando" || st.busy === "conectando";
}
async function run(action, data, okMsg) {
  try {
    await api(action, data);
    if (okMsg) toast(okMsg);
    lastContent = "";
    await refresh();
  } catch (e) {
    showAlert("⚠ " + esc(e.message));
  }
}

/* ---------------- abas ---------------- */
$$(".tab").forEach((t) => t.addEventListener("click", () => {
  $$(".tab").forEach((x) => x.classList.toggle("is-active", x === t));
  $$(".panel").forEach((p) => (p.hidden = p.id !== `tab-${t.dataset.tab}`));
  history.replaceState(null, "", `#${t.dataset.tab}`);
}));
$(`.tab[data-tab="${location.hash.slice(1)}"]`)?.click(); // reabre na mesma aba após recarregar

/* ---------------- desenho ---------------- */
function render() {
  renderCats();
  renderPhotos();
  renderVideos();
  renderDestaques();
  renderConfig();
}

function renderCats() {
  const cats = S.categories;
  if (!cats.find((c) => c.folder === currentCat)) currentCat = cats[0]?.folder || null;
  $("#cats").innerHTML = cats.map((c) =>
    `<button class="cat ${c.folder === currentCat ? "is-active" : ""}" data-cat="${esc(c.folder)}">${esc(c.label)}<b>${c.photos.length}</b></button>`
  ).join("") + `<button class="cat cat-new" id="newCat">＋ Nova categoria</button>`;
  $$("#cats .cat[data-cat]").forEach((b) => b.addEventListener("click", () => { currentCat = b.dataset.cat; render(); }));
  $("#newCat").addEventListener("click", async () => {
    const label = prompt("Nome da nova categoria (ex.: Shows, Esportes, Corporativo):");
    if (label) { await run("cat_create", { label }, "Categoria criada"); currentCat = S.categories.at(-1)?.folder; render(); }
  });
  const cat = cats.find((c) => c.folder === currentCat);
  $("#dropCat").textContent = cat ? cat.label : "—";
  $("#catTools").innerHTML = cat ? `
    <button class="btn btn-ghost" data-cmove="-1">◀ Mover categoria para antes</button>
    <button class="btn btn-ghost" data-cmove="1">Mover categoria para depois ▶</button>
    <button class="btn btn-ghost" id="catRename">✏️ Renomear</button>
    ${cat.photos.length ? "" : '<button class="btn btn-danger" id="catDelete">🗑 Apagar categoria</button>'}` : "";
  $$("[data-cmove]").forEach((b) => b.addEventListener("click", () => run("cat_move", { cat: currentCat, dir: +b.dataset.cmove }).then(() => {
    const label = cat.label;
    currentCat = S.categories.find((c) => c.label === label)?.folder;
    render();
  })));
  $("#catRename")?.addEventListener("click", async () => {
    const label = prompt("Novo nome da categoria:", cat.label);
    if (label && label !== cat.label) { await run("cat_rename", { cat: currentCat, label }, "Categoria renomeada"); currentCat = S.categories.find((c) => c.label === label)?.folder; render(); }
  });
  $("#catDelete")?.addEventListener("click", () => confirm(`Apagar a categoria “${cat.label}”?`) && run("cat_delete", { cat: currentCat }, "Categoria apagada"));
}

function renderPhotos() {
  const cat = S.categories.find((c) => c.folder === currentCat);
  const grid = $("#photoGrid");
  if (!cat) { grid.innerHTML = '<p class="empty">Crie uma categoria para começar.</p>'; return; }
  if (!cat.photos.length) { grid.innerHTML = '<p class="empty">Nenhuma foto nesta categoria ainda. Use o quadro acima para adicionar.</p>'; return; }
  grid.innerHTML = cat.photos.map((p, i) => `
    <div class="item" data-file="${esc(p.file)}">
      <div class="thumb">
        <img loading="lazy" src="/api/thumb?kind=photo&cat=${encodeURIComponent(cat.folder)}&file=${encodeURIComponent(p.file)}&v=${version}" alt="">
        <span class="num">${i + 1}</span>
        ${p.tags.includes("eventos") && cat.slug !== "eventos" ? '<span class="badge">Eventos</span>' : ""}
      </div>
      <div class="meta"><strong>${esc(p.title)}</strong><span>${esc(p.kind)}</span></div>
      <div class="acts">
        <button title="Mover para antes" data-act="left">◀</button>
        <button title="Mover para depois" data-act="right">▶</button>
        <button title="Editar legenda / categoria" data-act="edit">✏️</button>
        <button title="Remover do site" data-act="del" class="del">🗑</button>
      </div>
    </div>`).join("");
  $$("#photoGrid .item").forEach((el) => {
    const file = el.dataset.file;
    const p = cat.photos.find((x) => x.file === file);
    el.querySelector('[data-act="left"]').onclick = () => run("photo_move", { cat: cat.folder, file, dir: -1 });
    el.querySelector('[data-act="right"]').onclick = () => run("photo_move", { cat: cat.folder, file, dir: 1 });
    el.querySelector('[data-act="del"]').onclick = () => confirm(`Remover “${p.title}” do site?\n(A foto vai para a lixeira em CONTEUDO_DO_SITE/_lixeira)`) && run("photo_delete", { cat: cat.folder, file }, "Foto removida");
    el.querySelector('[data-act="edit"]').onclick = () => editPhoto(cat, p);
  });
}

function renderVideos() {
  const grid = $("#videoGrid");
  if (!S.videos.length) { grid.innerHTML = '<p class="empty">Nenhum vídeo ainda.</p>'; return; }
  grid.innerHTML = S.videos.map((v, i) => `
    <div class="item" data-file="${esc(v.file)}">
      <div class="thumb">
        ${v.ready ? `<img loading="lazy" src="/api/thumb?kind=video&file=${encodeURIComponent(v.file)}&v=${version}" alt="">` : '<div class="wait">⏳ Processando o vídeo…<br>pode levar alguns minutos</div>'}
        <span class="num">${i + 1}</span>
      </div>
      <div class="meta"><strong>${esc(v.title)}</strong><span>${esc(v.kind)}</span></div>
      <div class="acts">
        <button title="Mover para antes" data-act="left">◀</button>
        <button title="Mover para depois" data-act="right">▶</button>
        <button title="Editar legenda / trocar capa" data-act="edit">✏️</button>
        <button title="Remover do site" data-act="del" class="del">🗑</button>
      </div>
    </div>`).join("");
  $$("#videoGrid .item").forEach((el) => {
    const file = el.dataset.file;
    const v = S.videos.find((x) => x.file === file);
    el.querySelector('[data-act="left"]').onclick = () => run("video_move", { file, dir: -1 });
    el.querySelector('[data-act="right"]').onclick = () => run("video_move", { file, dir: 1 });
    el.querySelector('[data-act="del"]').onclick = () => confirm(`Remover o vídeo “${v.title}” do site?`) && run("video_delete", { file }, "Vídeo removido");
    el.querySelector('[data-act="edit"]').onclick = () => editVideo(v);
  });
}

function renderDestaques() {
  const d = S.destaques;
  $$("[data-destaque]").forEach((img) => (img.src = `/api/thumb?kind=destaque&name=${img.dataset.destaque}&v=${version}`));
  const box = $("#introPreview");
  if (!d.apresentacao) box.innerHTML = "<span>Nenhum vídeo de apresentação ainda.</span>";
  else if (!d.apresentacao_ready) box.innerHTML = "<span>⏳ Processando o vídeo… pode levar alguns minutos.</span>";
  else box.innerHTML = `<video controls preload="metadata" src="/video/apresentacao.mp4?v=${version}"></video>`;
  $("#introDelete").hidden = !d.apresentacao;
}

function renderConfig() {
  const c = S.config;
  if (!configFilled) {
    $("#cfgWhats").value = c.whatsapp || "";
    $("#cfgInsta").value = c.instagram ? "@" + c.instagram : "";
    $("#cfgEmail").value = c.email || "";
    $("#cfgProject").value = c.cloudflare_projeto || "alanamizo";
    configFilled = true;
  }
  $("#cfUrl").textContent = `https://${c.cloudflare_projeto || "alanamizo"}.pages.dev`;
  $("#lastPublish").textContent = c.ultima_publicacao ? `Última publicação: ${c.ultima_publicacao}` : "Ainda não publicado por este painel.";
  const cf = S.status.cloudflare;
  $("#cfStatus").innerHTML = !cf.checked ? "Verificando conexão…" :
    cf.logged ? `✅ Conectado${cf.account ? ` como <b>${esc(cf.account)}</b>` : ""}.` :
    "❌ Ainda não conectado. Clique abaixo e entre com a conta do Cloudflare (só precisa fazer uma vez).";
  $("#cfLogin").textContent = cf.logged ? "Reconectar / trocar conta" : "Conectar ao Cloudflare";
}

/* ---------------- janela de envio / edição ---------------- */
function openDialog({ title, previews = [], values = {}, showCat = false, showEventos = true, showPos = false, okText = "Salvar" }) {
  const dlg = $("#dlg");
  $("#dlgTitle").textContent = title;
  $("#dlgPreview").innerHTML = previews.map((u) => `<img src="${u}" alt="">`).join("");
  $("#fTitle").value = values.title || "";
  $("#fKind").value = values.kind || "";
  $("#fEventos").checked = !!values.eventos;
  $("#fEvWrap").hidden = !showEventos;
  $("#fCatWrap").hidden = !showCat;
  $("#fCat").innerHTML = S.categories.map((c) => `<option value="${esc(c.folder)}" ${c.folder === values.cat ? "selected" : ""}>${esc(c.label)}</option>`).join("");
  $("#fPosWrap").hidden = !showPos;
  $("#dlgProgress").hidden = true;
  $("#dlgOk").textContent = okText;
  $("#dlgOk").disabled = false;
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.onclose = () => resolve(dlg.returnValue === "ok" ? {
      title: $("#fTitle").value.trim(), kind: $("#fKind").value.trim(), eventos: $("#fEventos").checked,
      cat: $("#fCat").value, pos: $('input[name="pos"]:checked').value,
    } : null);
  });
}
// mantém a janela aberta durante o envio e mostra o progresso
function dialogProgress(frac, label) {
  const p = $("#dlgProgress");
  p.hidden = false;
  p.querySelector("div").style.width = `${Math.round(frac * 100)}%`;
  p.querySelector("span").textContent = label;
}

async function addPhotos(files) {
  files = [...files].filter((f) => /\.(jpe?g|png|webp)$/i.test(f.name));
  if (!files.length) return showAlert("Escolha fotos em JPG ou PNG. (Fotos HEIC do iPhone: exporte como JPG antes.)");
  const cat = S.categories.find((c) => c.folder === currentCat);
  if (!cat) return showAlert("Crie uma categoria primeiro.");
  const previews = files.slice(0, 12).map((f) => URL.createObjectURL(f));
  const v = await openDialog({
    title: `Adicionar ${files.length} foto${files.length > 1 ? "s" : ""} em ${cat.label}`, previews,
    values: { eventos: false }, showEventos: cat.slug !== "eventos", showPos: true, okText: "Enviar",
  });
  if (!v) return;
  await sendFiles(files, (f) => ({ kind: "photo", cat: cat.folder, title: v.title, type: v.kind, eventos: v.eventos ? "1" : "0", pos: v.pos }), "foto");
}

async function addVideo(files) {
  const f = [...files].find((x) => /\.(mp4|mov|m4v)$/i.test(x.name));
  if (!f) return showAlert("Escolha um vídeo MP4 ou MOV.");
  const v = await openDialog({ title: "Adicionar vídeo", values: {}, showEventos: false, showPos: true, okText: "Enviar" });
  if (!v) return;
  await sendFiles([f], () => ({ kind: "video", title: v.title, type: v.kind, pos: v.pos }), "vídeo");
}

async function sendFiles(files, paramsFor, noun) {
  const dlg = $("#dlg");
  dlg.showModal();
  $("#dlgOk").disabled = true;
  // envia na ordem inversa quando for "no início", para manter a ordem escolhida
  const list = paramsFor(files[0]).pos === "start" ? [...files].reverse() : files;
  try {
    for (let i = 0; i < list.length; i++) {
      await uploadFile(list[i], paramsFor(list[i]), (p) => dialogProgress((i + p) / list.length, `Enviando ${noun} ${i + 1} de ${list.length}…`));
    }
    dialogProgress(1, "Pronto!");
    toast(`${list.length} ${noun}${list.length > 1 ? "s" : ""} adicionad${noun === "foto" ? "a" : "o"}${list.length > 1 ? "s" : ""}`);
  } catch (e) {
    showAlert("⚠ " + esc(e.message));
  } finally {
    dlg.close();
    lastContent = "";
    refresh();
  }
}

async function editPhoto(cat, p) {
  const v = await openDialog({
    title: "Editar foto", previews: [`/api/thumb?kind=photo&cat=${encodeURIComponent(cat.folder)}&file=${encodeURIComponent(p.file)}&v=${version}`],
    values: { title: p.title, kind: p.kind, eventos: p.tags.includes("eventos"), cat: cat.folder }, showCat: true, showEventos: true,
  });
  if (v) run("photo_update", { cat: cat.folder, file: p.file, title: v.title, kind: v.kind, eventos: v.eventos, newcat: v.cat }, "Foto atualizada");
}

async function editVideo(vd) {
  const v = await openDialog({ title: "Editar vídeo", values: { title: vd.title, kind: vd.kind }, showEventos: false });
  if (v) run("video_update", { file: vd.file, title: v.title, kind: v.kind }, "Vídeo atualizado");
}

/* ---------------- áreas de soltar arquivos ---------------- */
function dropZone(el, input, handler) {
  input.addEventListener("change", () => { handler(input.files); input.value = ""; });
  ["dragenter", "dragover"].forEach((ev) => el.addEventListener(ev, (e) => { e.preventDefault(); el.classList.add("is-over"); }));
  ["dragleave", "drop"].forEach((ev) => el.addEventListener(ev, () => el.classList.remove("is-over")));
  el.addEventListener("drop", (e) => { e.preventDefault(); handler(e.dataTransfer.files); });
}
dropZone($("#photoDrop"), $("#photoInput"), addPhotos);
dropZone($("#videoDrop"), $("#videoInput"), addVideo);
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

/* ---------------- destaques ---------------- */
$$("[data-upload]").forEach((input) => input.addEventListener("change", async () => {
  const f = input.files[0];
  input.value = "";
  if (!f) return;
  const kind = input.dataset.upload;
  toast("Enviando…");
  try {
    await uploadFile(f, { kind }, (p) => setStatus("busy", `Enviando… ${Math.round(p * 100)}%`));
    toast(kind === "apresentacao" ? "Vídeo enviado! Processando…" : "Foto trocada!");
  } catch (e) {
    showAlert("⚠ " + esc(e.message));
  }
  lastContent = "";
  refresh();
}));
$("#introDelete").addEventListener("click", () => confirm("Remover o vídeo de apresentação do site?") && run("intro_delete", {}, "Vídeo de apresentação removido"));

/* ---------------- configurações e publicação ---------------- */
$("#cfgSave").addEventListener("click", () => run("config", { whatsapp: $("#cfgWhats").value, instagram: $("#cfgInsta").value, email: $("#cfgEmail").value }, "Contatos salvos").then(() => { configFilled = false; render(); }));
$("#projSave").addEventListener("click", () => run("config", { cloudflare_projeto: $("#cfgProject").value }, "Nome do projeto salvo").then(() => { configFilled = false; render(); }));
$("#cfLogin").addEventListener("click", () => run("login", {}, "Abrindo o Cloudflare no navegador…"));
$("#publishBtn").addEventListener("click", () => {
  if (!S.status.cloudflare.logged) {
    $$(".tab").find((t) => t.dataset.tab === "config").click();
    return showAlert("Antes da primeira publicação, clique em <b>Conectar ao Cloudflare</b> (aqui embaixo) e entre na sua conta. Só precisa fazer isso uma vez.");
  }
  $("#alert").hidden = true;
  run("publish", {}, "Publicando… isso leva 1 a 2 minutos");
});

refresh();
