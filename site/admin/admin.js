/* Painel online — Amizo Produções Audiovisuais. Fala com /api/admin/* (Cloudflare Pages Functions). */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let S = null;          // estado vindo do servidor
let currentCat = null; // id da categoria aberta

/* ================================================================ servidor */
async function api(path, data, isForm = false) {
  const opts = { method: data === undefined ? "GET" : "POST", credentials: "same-origin" };
  if (data !== undefined) {
    opts.body = isForm ? data : JSON.stringify(data);
    if (!isForm) opts.headers = { "Content-Type": "application/json" };
  }
  let r;
  try {
    r = await fetch(`/api/${path}`, opts);
  } catch {
    throw new Error("Sem conexão com a internet. Tente de novo.");
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && path.startsWith("admin/")) { showLogin(); throw new Error(j.error || "Entre novamente."); }
  if (!r.ok) throw new Error(j.error || "Algo deu errado.");
  return j;
}
async function load() {
  S = await api("admin/state");
  render();
}
async function run(path, data, okMsg) {
  setStatus("busy", "Salvando…");
  try {
    await api(path, data);
    if (okMsg) toast(okMsg);
    await load();
    setStatus("", "Salvo. Já está no site (pode levar até 1 minuto para aparecer).");
  } catch (e) {
    setStatus("error", e.message);
    showAlert("⚠ " + esc(e.message));
  }
}

/* ================================================================ login */
function showLogin() {
  $("#app").hidden = true;
  $("#login").hidden = false;
  $("#loginPass").focus();
}
$("#loginForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  $("#loginErr").textContent = "";
  try {
    await api("login", { password: $("#loginPass").value });
    $("#loginPass").value = "";
    await start();
  } catch (err) {
    $("#loginErr").textContent = err.message;
  }
});
async function start() {
  try {
    await load();
  } catch (e) {
    // sem sessão, api() já abriu o login; qualquer outro erro aparece na tela de login
    if ($("#login").hidden) { showLogin(); $("#loginErr").textContent = e.message; }
    return;
  }
  $("#login").hidden = true;
  $("#app").hidden = false;
  setStatus("", "Tudo certo. O que você mudar aqui vai direto para o site.");
  installHint();
}

/* ================================================================ avisos */
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.classList.add("is-on");
  clearTimeout(toast.t);
  toast.t = setTimeout(() => t.classList.remove("is-on"), 2600);
}
function showAlert(html, ok = false) {
  const a = $("#alert");
  a.innerHTML = html + ' <button class="btn btn-ghost" style="min-height:30px;padding:4px 10px;margin-left:10px" type="button">OK</button>';
  a.querySelector("button").onclick = () => (a.hidden = true);
  a.classList.toggle("is-ok", ok);
  a.hidden = false;
  window.scrollTo({ top: 0, behavior: "smooth" });
}
function setStatus(kind, text) {
  $("#status").className = "status" + (kind ? ` is-${kind}` : "");
  $("#statusText").textContent = text;
}
function installHint() {
  const standalone = matchMedia("(display-mode: standalone)").matches || navigator.standalone;
  let seen = false;
  try { seen = localStorage.getItem("aa_install_hint") === "1"; } catch {}
  if (standalone || seen) return;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
  const android = /android/i.test(navigator.userAgent);
  if (!ios && !android) return;
  const box = $("#install");
  box.innerHTML = (ios
    ? "📲 <b>Dica:</b> para usar como aplicativo, toque em <b>Compartilhar</b> (quadrado com seta) e depois em <b>Adicionar à Tela de Início</b>."
    : "📲 <b>Dica:</b> para usar como aplicativo, toque no menu <b>⋮</b> do navegador e depois em <b>Adicionar à tela inicial</b>.")
    + ' <button class="btn btn-ghost" type="button" style="min-height:30px;padding:4px 10px;margin-left:8px">Entendi</button>';
  box.querySelector("button").onclick = () => { box.hidden = true; try { localStorage.setItem("aa_install_hint", "1"); } catch {} };
  box.hidden = false;
}

/* ================================================================ abas */
$$(".tab").forEach((t) => t.addEventListener("click", () => {
  $$(".tab").forEach((x) => x.classList.toggle("is-active", x === t));
  $$(".panel").forEach((p) => (p.hidden = p.id !== `tab-${t.dataset.tab}`));
  history.replaceState(null, "", `#${t.dataset.tab}`);
}));
$(`.tab[data-tab="${location.hash.slice(1)}"]`)?.click();

/* ================================================================ desenho */
const catOf = (id) => S.cats.find((c) => c.id === id);
const photosOf = (id) => S.photos.filter((p) => p.cat_id === id);

function render() {
  renderCats();
  renderPhotos();
  renderVideos();
  renderHighlights();
  renderConfig();
  renderPartners();
}

/* ---------- parcerias ---------- */
const P_STATUS = { novo: "Novo", conversando: "Conversando", parceiro: "Parceiro", arquivado: "Arquivado" };
const P_AREAS = ["Estúdio fotográfico", "Maquiagem e cabelo", "Figurino e moda", "Cerimonial e eventos", "Espaço ou locação", "Agência ou marca", "Outro"];
function partnerFields(p) {
  const f = (k, label, extra = "") => `<label class="field">${label}<input data-f="${k}" value="${esc(p[k] ?? "")}" ${extra}></label>`;
  return `<div class="pgrid">
    ${f("nome", "Nome", 'maxlength="80"')}
    ${f("empresa", "Empresa", 'maxlength="80"')}
    <label class="field">Área<select data-f="area">${P_AREAS.map((a) => `<option ${a === p.area ? "selected" : ""}>${a}</option>`).join("")}</select></label>
    ${f("whatsapp", "WhatsApp", 'inputmode="tel" maxlength="20"')}
    ${f("instagram", "Instagram <small>(sem @)</small>", 'maxlength="60"')}
    ${f("cidade", "Cidade", 'maxlength="60"')}
    ${f("codigo", "Código da parceria <small>(letras e números)</small>", 'maxlength="20" style="text-transform:uppercase"')}
    ${f("desconto_pct", "Desconto da Amizo com o código <small>(%; 0 = nenhum)</small>", 'type="number" min="0" max="50" step="1"')}
    ${f("validade", "Válido até <small>(vazio = sem prazo)</small>", 'type="date"')}
  </div>
  <label class="field">O que o parceiro oferece aos clientes da Amizo <small>(aparece no site e no orçamento)</small><input data-f="oferta" value="${esc(p.oferta || "")}" maxlength="200" placeholder="ex.: 10% na maquiagem social"></label>
  <label class="check"><input type="checkbox" data-f="publico" ${p.publico ? "checked" : ""}> Mostrar este parceiro na página do site</label>`;
}
function collectPartner(el, base) {
  const v = { ...base };
  el.querySelectorAll("[data-f]").forEach((i) => (v[i.dataset.f] = i.type === "checkbox" ? i.checked : i.value));
  return v;
}
$("#partnerNew").onclick = () => {
  const box = $("#partnerList");
  if ($("#pnew")) return $("#pnew").scrollIntoView({ behavior: "smooth" });
  box.insertAdjacentHTML("afterbegin", `<article class="lead" id="pnew"><header><strong>Novo parceiro</strong></header>
    ${partnerFields({ area: P_AREAS[1], publico: 1 })}
    <div class="row"><button class="btn btn-gold" data-save>Cadastrar</button><button class="btn btn-ghost" data-cancel>Cancelar</button></div></article>`);
  const el = $("#pnew");
  el.querySelector("[data-cancel]").onclick = () => el.remove();
  el.querySelector("[data-save]").onclick = () => run("admin/partners/save", collectPartner(el, { status: "parceiro" }), "Parceiro cadastrado");
};
let partnerFilter = "ativos";
function renderPartners() {
  const all = S.partners || [];
  const novos = all.filter((p) => p.status === "novo").length;
  $("#partnerCount").hidden = !novos;
  $("#partnerCount").textContent = novos;
  const filters = { ativos: "Em aberto", parceiro: "Parceiros", arquivado: "Arquivados", todos: "Todos" };
  $("#partnerFilter").innerHTML = Object.entries(filters).map(([k, l]) =>
    `<button class="chip ${k === partnerFilter ? "is-active" : ""}" data-pf="${k}">${l}</button>`).join("");
  $$("[data-pf]").forEach((b) => (b.onclick = () => { partnerFilter = b.dataset.pf; renderPartners(); }));
  const list = all.filter((p) => partnerFilter === "todos" || (partnerFilter === "ativos" ? ["novo", "conversando"].includes(p.status) : p.status === partnerFilter));
  if (!list.length) { $("#partnerList").innerHTML = '<p class="empty">Nenhum pedido aqui.</p>'; return; }
  $("#partnerList").innerHTML = list.map((p) => {
    const msg = encodeURIComponent(`Olá, ${p.nome}! Aqui é da Amizo Produções. Recebemos seu contato de parceria pelo site. [PARCERIA]`);
    const when = new Date(p.created.replace(" ", "T") + "Z").toLocaleDateString("pt-BR");
    return `<article class="lead" data-id="${esc(p.id)}">
      <header><strong>${esc(p.nome)}${p.empresa ? " · " + esc(p.empresa) : ""}</strong><span class="tag ${esc(p.status)}">${esc(P_STATUS[p.status] || p.status)}</span></header>
      <small>${esc(p.area)}${p.cidade ? " · " + esc(p.cidade) : ""} · recebido em ${when}</small>
      ${p.proposta ? `<p>${esc(p.proposta)}</p>` : ""}
      ${p.codigo ? `<small>Código <b class="codigo">${esc(p.codigo)}</b>${p.oferta ? " · " + esc(p.oferta) : ""}${p.publico ? " · aparece no site" : ""}</small>` : ""}
      <details><summary>Dados da parceria (código e desconto)</summary>${partnerFields(p)}
        <button class="btn btn-gold" data-full>Salvar dados da parceria</button></details>
      <label class="field">Anotações<input data-notes value="${esc(p.notes)}" maxlength="1000"></label>
      <div class="row">
        <a class="btn btn-gold" target="_blank" rel="noopener" href="https://wa.me/${esc(p.whatsapp.startsWith("55") ? p.whatsapp : "55" + p.whatsapp)}?text=${msg}">WhatsApp</a>
        <select data-status>${Object.entries(P_STATUS).map(([k, l]) => `<option value="${k}" ${k === p.status ? "selected" : ""}>${l}</option>`).join("")}</select>
        <button class="btn btn-ghost" data-save>Salvar</button>
        <button class="btn btn-danger" data-del>Apagar</button>
      </div>
    </article>`;
  }).join("");
  $$("#partnerList .lead").forEach((el) => {
    const id = el.dataset.id;
    el.querySelector("[data-save]").onclick = () => run("admin/partners/status", { id, status: el.querySelector("[data-status]").value, notes: el.querySelector("[data-notes]").value }, "Parceria atualizada");
    el.querySelector("[data-del]").onclick = () => confirm("Apagar este pedido de parceria?") && run("admin/partners/delete", { id }, "Pedido apagado");
    el.querySelector("[data-full]").onclick = () => {
      const st = el.querySelector("[data-status]").value;
      run("admin/partners/save", collectPartner(el.querySelector("details"), { id, status: st === "novo" || st === "conversando" ? "parceiro" : st, notes: el.querySelector("[data-notes]").value }), "Parceria salva");
    };
  });
}

function renderCats() {
  if (!catOf(currentCat)) currentCat = S.cats[0]?.id ?? null;
  $("#cats").innerHTML = S.cats.map((c) =>
    `<button class="cat ${c.id === currentCat ? "is-active" : ""}" data-cat="${c.id}">${esc(c.label)}<b>${photosOf(c.id).length}</b></button>`
  ).join("") + `<button class="cat cat-new" id="newCat">＋ Nova categoria</button>`;
  $$("#cats .cat[data-cat]").forEach((b) => (b.onclick = () => { currentCat = +b.dataset.cat; render(); }));
  $("#newCat").onclick = async () => {
    const label = prompt("Nome da nova categoria (ex.: Shows, Esportes, Corporativo):");
    if (!label) return;
    try {
      const r = await api("admin/categories/create", { label });
      currentCat = r.id;
      await load();
      toast("Categoria criada");
    } catch (e) { showAlert("⚠ " + esc(e.message)); }
  };
  const cat = catOf(currentCat);
  $("#dropCat").textContent = cat ? cat.label : "—";
  $("#catTools").innerHTML = cat ? `
    <button class="btn btn-ghost" data-cmove="-1">◀ Categoria antes</button>
    <button class="btn btn-ghost" data-cmove="1">Categoria depois ▶</button>
    <button class="btn btn-ghost" id="catRename">✏️ Renomear</button>
    ${photosOf(cat.id).length ? "" : '<button class="btn btn-danger" id="catDelete">🗑 Apagar categoria</button>'}` : "";
  $$("[data-cmove]").forEach((b) => (b.onclick = () => run("admin/categories/move", { id: cat.id, dir: +b.dataset.cmove })));
  if ($("#catRename")) $("#catRename").onclick = () => {
    const label = prompt("Novo nome da categoria:", cat.label);
    if (label && label !== cat.label) run("admin/categories/rename", { id: cat.id, label }, "Categoria renomeada");
  };
  if ($("#catDelete")) $("#catDelete").onclick = () =>
    confirm(`Apagar a categoria “${cat.label}”?`) && run("admin/categories/delete", { id: cat.id }, "Categoria apagada");
}

function renderPhotos() {
  const grid = $("#photoGrid");
  const cat = catOf(currentCat);
  if (!cat) { grid.innerHTML = '<p class="empty">Crie uma categoria para começar.</p>'; return; }
  const list = photosOf(cat.id);
  if (!list.length) { grid.innerHTML = '<p class="empty">Nenhuma foto nesta categoria ainda. Use o quadro acima para adicionar.</p>'; return; }
  grid.innerHTML = list.map((p, i) => `
    <div class="item" data-id="${esc(p.id)}">
      <div class="thumb">
        <img loading="lazy" src="${esc(p.thumb)}" alt="">
        <span class="num">${i + 1}</span>
        ${p.tags.includes("eventos") && cat.slug !== "eventos" ? '<span class="badge">Eventos</span>' : ""}
      </div>
      <div class="meta"><strong>${esc(p.title)}</strong><span>${esc(p.kind)}</span></div>
      <div class="acts">
        <button title="Mover para antes" data-act="left">◀</button>
        <button title="Mover para depois" data-act="right">▶</button>
        <button title="Editar" data-act="edit">✏️</button>
        <button title="Remover do site" data-act="del" class="del">🗑</button>
      </div>
    </div>`).join("");
  $$("#photoGrid .item").forEach((el) => {
    const p = list.find((x) => x.id === el.dataset.id);
    el.querySelector('[data-act="left"]').onclick = () => run("admin/photos/move", { id: p.id, dir: -1 });
    el.querySelector('[data-act="right"]').onclick = () => run("admin/photos/move", { id: p.id, dir: 1 });
    el.querySelector('[data-act="del"]').onclick = () => confirm(`Remover “${p.title}” do site? Isso não pode ser desfeito.`) && run("admin/photos/delete", { id: p.id }, "Foto removida");
    el.querySelector('[data-act="edit"]').onclick = () => editPhoto(p);
  });
}

function renderVideos() {
  const grid = $("#videoGrid");
  if (!S.videos.length) { grid.innerHTML = '<p class="empty">Nenhum vídeo ainda.</p>'; return; }
  grid.innerHTML = S.videos.map((v, i) => `
    <div class="item" data-id="${esc(v.id)}">
      <div class="thumb ${v.vertical ? "vertical" : ""}">
        <img loading="lazy" src="${esc(v.poster)}" alt="">
        <span class="num">${i + 1}</span>
        ${v.type === "youtube" ? '<span class="badge">YouTube</span>' : ""}
      </div>
      <div class="meta"><strong>${esc(v.title)}</strong><span>${esc(v.kind)}</span></div>
      <div class="acts">
        <button title="Mover para antes" data-act="left">◀</button>
        <button title="Mover para depois" data-act="right">▶</button>
        <button title="Editar" data-act="edit">✏️</button>
        <button title="Remover do site" data-act="del" class="del">🗑</button>
      </div>
    </div>`).join("");
  $$("#videoGrid .item").forEach((el) => {
    const v = S.videos.find((x) => x.id === el.dataset.id);
    el.querySelector('[data-act="left"]').onclick = () => run("admin/videos/move", { id: v.id, dir: -1 });
    el.querySelector('[data-act="right"]').onclick = () => run("admin/videos/move", { id: v.id, dir: 1 });
    el.querySelector('[data-act="del"]').onclick = () => confirm(`Remover o vídeo “${v.title}” do site?`) && run("admin/videos/delete", { id: v.id }, "Vídeo removido");
    el.querySelector('[data-act="edit"]').onclick = () => editVideo(v);
  });
}

function renderHighlights() {
  const s = S.settings;
  $("#logoPreview").hidden = !s.logo;
  if (s.logo) $("#logoPreview").src = s.logo;
  $("#logoNone").hidden = !!s.logo;
  $("#logoOnly").checked = s.logo_only === "1";
  $$("[data-highlight]").forEach((img) => {
    const u = s[img.dataset.highlight] || (img.dataset.highlight === "sobre_alanna" ? "" : `/img/${img.dataset.highlight}.jpg`);
    img.hidden = !u;
    if (u) img.src = u;
  });
  $("#alannaPhotoRemind").hidden = !!s.sobre_alanna;
  if (!renderHighlights.done) {
    $("#alCargo").value = s.alanna_cargo || "";
    $("#alBio").value = s.alanna_bio || "";
    renderHighlights.done = true;
  }
  $("#introPreview").innerHTML = s.intro_yt
    ? `<iframe src="https://www.youtube-nocookie.com/embed/${esc(s.intro_yt)}?rel=0" allowfullscreen></iframe>`
    : "<span>Nenhum vídeo de apresentação ainda.</span>";
  $("#introDelete").hidden = !s.intro_yt;
  if (document.activeElement !== $("#introUrl")) $("#introUrl").value = s.intro_yt ? `https://youtu.be/${s.intro_yt}` : "";
}

function renderConfig() {
  const s = S.settings;
  if (renderConfig.done) return; // não apaga o que está sendo digitado
  $("#cfgWhats").value = s.whatsapp || "";
  $("#cfgInsta").value = s.instagram ? "@" + s.instagram : "";
  $("#cfgEmail").value = s.email || "";
  $("#cfgWaLink").value = s.whatsapp_link || "";
  renderConfig.done = true;
}

/* ================================================================ janela de envio/edição */
function openDialog({ title, previews = [], values = {}, show = {}, okText = "Salvar" }) {
  const dlg = $("#dlg");
  $("#dlgTitle").textContent = title;
  $("#dlgPreview").innerHTML = previews.map((u) => `<img src="${u}" alt="">`).join("");
  $("#fUrl").value = values.url || "";
  $("#fTitle").value = values.title || "";
  $("#fKind").value = values.kind || "";
  $("#fEventos").checked = !!values.eventos;
  $("#fVertical").checked = !!values.vertical;
  $("#fCat").innerHTML = S.cats.map((c) => `<option value="${c.id}" ${c.id === values.cat ? "selected" : ""}>${esc(c.label)}</option>`).join("");
  $("#fUrlWrap").hidden = !show.url;
  $("#fCatWrap").hidden = !show.cat;
  $("#fEvWrap").hidden = !show.eventos;
  $("#fVertWrap").hidden = !show.vertical;
  $("#fPosWrap").hidden = !show.pos;
  $("#fAutorWrap").hidden = !show.autor;
  try { $("#fAutor").value = localStorage.getItem("aa_autor") ?? "ALAN"; } catch {}
  $("#fUrl").required = !!show.url;
  $("#dlgProgress").hidden = true;
  $("#dlgOk").textContent = okText;
  $("#dlgOk").disabled = false;
  $("#dlgCancel").disabled = false;
  dlg.returnValue = "";
  dlg.showModal();
  return new Promise((resolve) => {
    dlg.onclose = () => resolve(dlg.returnValue === "ok" ? {
      url: $("#fUrl").value.trim(), title: $("#fTitle").value.trim(), kind: $("#fKind").value.trim(),
      eventos: $("#fEventos").checked, vertical: $("#fVertical").checked, cat: +$("#fCat").value,
      pos: $('input[name="pos"]:checked').value, autor: $("#fAutor").value,
    } : null);
  });
}
function progress(frac, label) {
  const p = $("#dlgProgress");
  p.hidden = false;
  p.querySelector("div").style.width = `${Math.round(frac * 100)}%`;
  p.querySelector("span").textContent = label;
}

/* ---------- fotos: marca © e redimensionamento no próprio aparelho ---------- */
// assinatura: "© AMIZO PRODUÇÕES · ALAN" (ou ALANNA, ou só a produtora)
const AUTHORS = { ALAN: "Alan Amizo", ALANNA: "Alanna Amizo", "": "Amizo Producoes Audiovisuais" };
const markText = (autor) => "©  " + [...("AMIZO PRODUÇÕES" + (autor ? " · " + autor : ""))].join(" ");

async function loadBitmap(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    // alguns navegadores não decodificam via createImageBitmap: usa <img>
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } catch {
      throw new Error(`Não consegui abrir “${file.name}”. Use fotos JPG ou PNG (no iPhone, fotos HEIC: envie como “Mais compatível”).`);
    } finally {
      setTimeout(() => URL.revokeObjectURL(url), 5000);
    }
  }
}

async function renderJpeg(src, longEdge, quality, autor = "") {
  const MARK = markText(autor);
  const sw = src.width, sh = src.height;
  const k = Math.min(1, longEdge / Math.max(sw, sh));
  const W = Math.round(sw * k), H = Math.round(sh * k);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.imageSmoothingQuality = "high";
  g.drawImage(src, 0, 0, W, H);
  // marca © no canto inferior direito
  const size = Math.max(14, Math.round(Math.min(W, H) * 0.022));
  g.font = `500 ${size}px Manrope, "Segoe UI", sans-serif`;
  g.textBaseline = "top";
  const m = Math.round(Math.min(W, H) * 0.035);
  const x = W - m - g.measureText(MARK).width, y = H - m - size;
  g.fillStyle = "rgba(0,0,0,.35)";
  g.fillText(MARK, x + 1, y + 1);
  g.fillStyle = "rgba(255,255,255,.73)";
  g.fillText(MARK, x, y);
  let blob = await new Promise((r) => c.toBlob(r, "image/jpeg", quality));
  blob = await withCopyright(blob, AUTHORS[autor] || AUTHORS[""]);
  return { blob, w: W, h: H };
}

// grava autor e direitos autorais dentro do JPG (EXIF: Artist e Copyright)
async function withCopyright(blob, artist) {
  const strs = [[artist, 0x013b], [`(c) ${new Date().getFullYear()} Amizo Producoes Audiovisuais. Todos os direitos reservados. Lei 9.610/98`, 0x8298]];
  const enc = new TextEncoder();
  const data = strs.map(([s]) => enc.encode(s + "\0"));
  const ifdSize = 2 + strs.length * 12 + 4;
  let off = 8 + ifdSize;
  const tiff = new Uint8Array(off + data.reduce((a, d) => a + d.length, 0));
  const v = new DataView(tiff.buffer);
  tiff.set([0x49, 0x49, 0x2a, 0x00]); v.setUint32(4, 8, true);
  v.setUint16(8, strs.length, true);
  strs.forEach(([, tag], i) => {
    const e = 10 + i * 12;
    v.setUint16(e, tag, true); v.setUint16(e + 2, 2, true); v.setUint32(e + 4, data[i].length, true); v.setUint32(e + 8, off, true);
    tiff.set(data[i], off); off += data[i].length;
  });
  const head = enc.encode("Exif\0\0");
  const seg = new Uint8Array(4 + head.length + tiff.length);
  seg.set([0xff, 0xe1, (seg.length - 2) >> 8, (seg.length - 2) & 255]);
  seg.set(head, 4); seg.set(tiff, 4 + head.length);
  const jpg = new Uint8Array(await blob.arrayBuffer());
  let at = 2; // depois do SOI; pula o APP0 (JFIF) se houver
  if (jpg[2] === 0xff && jpg[3] === 0xe0) at = 4 + ((jpg[4] << 8) | jpg[5]);
  return new Blob([jpg.slice(0, at), seg, jpg.slice(at)], { type: "image/jpeg" });
}

async function prepareImage(file, autor) {
  await document.fonts.load("500 20px Manrope").catch(() => {});
  const src = await loadBitmap(file);
  const full = await renderJpeg(src, 2000, 0.84, autor);
  const thumb = await renderJpeg(src, 900, 0.8, autor);
  src.close?.();
  return { full, thumb };
}

async function addPhotos(files) {
  files = [...files].filter((f) => f.type.startsWith("image/") || /\.(jpe?g|png|webp|heic)$/i.test(f.name));
  if (!files.length) return showAlert("Escolha fotos (JPG ou PNG).");
  const cat = catOf(currentCat);
  if (!cat) return showAlert("Crie uma categoria primeiro.");
  const previews = files.slice(0, 12).map((f) => URL.createObjectURL(f));
  const v = await openDialog({
    title: `Adicionar ${files.length} foto${files.length > 1 ? "s" : ""} em ${cat.label}`, previews,
    show: { eventos: cat.slug !== "eventos", pos: true, autor: true }, okText: "Enviar",
  });
  previews.forEach((u) => URL.revokeObjectURL(u));
  if (!v) return;
  try { localStorage.setItem("aa_autor", v.autor); } catch {}
  const dlg = $("#dlg");
  dlg.showModal();
  $("#dlgOk").disabled = true;
  $("#dlgCancel").disabled = true;
  // "no início": envia de trás para frente para manter a ordem escolhida
  const list = v.pos === "start" ? [...files].reverse() : files;
  let done = 0;
  try {
    for (const f of list) {
      progress(done / list.length, `Preparando foto ${done + 1} de ${list.length}…`);
      const img = await prepareImage(f, v.autor);
      progress((done + 0.5) / list.length, `Enviando foto ${done + 1} de ${list.length}…`);
      const fd = new FormData();
      fd.append("full", img.full.blob, "full.jpg");
      fd.append("thumb", img.thumb.blob, "thumb.jpg");
      fd.append("w", img.full.w); fd.append("h", img.full.h);
      fd.append("cat", cat.id); fd.append("title", v.title); fd.append("kind", v.kind);
      fd.append("eventos", v.eventos ? "1" : "0"); fd.append("pos", v.pos);
      await api("admin/photos/add", fd, true);
      done++;
    }
    progress(1, "Pronto!");
    toast(`${done} foto${done > 1 ? "s" : ""} adicionada${done > 1 ? "s" : ""}`);
  } catch (e) {
    showAlert(`⚠ ${esc(e.message)}${done ? ` (${done} foto(s) foram enviadas antes do erro)` : ""}`);
  } finally {
    dlg.close();
    await load().catch(() => {});
  }
}

async function editPhoto(p) {
  const v = await openDialog({
    title: "Editar foto", previews: [esc(p.thumb)],
    values: { title: p.title, kind: p.kind, eventos: p.tags.includes("eventos"), cat: p.cat_id },
    show: { cat: true, eventos: true },
  });
  if (v) run("admin/photos/update", { id: p.id, title: v.title, kind: v.kind, eventos: v.eventos, cat: v.cat }, "Foto atualizada");
}

/* ---------- vídeos (YouTube) ---------- */
$("#addVideo").onclick = async () => {
  const v = await openDialog({ title: "Adicionar vídeo do YouTube", show: { url: true, vertical: true, pos: true }, okText: "Adicionar" });
  if (v) run("admin/videos/add", { url: v.url, title: v.title, kind: v.kind, vertical: v.vertical, pos: v.pos }, "Vídeo adicionado");
};
async function editVideo(vd) {
  const v = await openDialog({ title: "Editar vídeo", values: { title: vd.title, kind: vd.kind, vertical: vd.vertical }, show: { vertical: true } });
  if (v) run("admin/videos/update", { id: vd.id, title: v.title, kind: v.kind, vertical: v.vertical }, "Vídeo atualizado");
}

/* ---------- logo ---------- */
// redesenha num canvas: mantém a transparência, limita o tamanho e descarta qualquer coisa estranha do arquivo
$("#logoFile").addEventListener("change", async (e) => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  setStatus("busy", "Preparando o logo…");
  try {
    const bmp = await loadBitmap(f);
    const k = Math.min(1, 800 / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, "image/png"));
    const fd = new FormData();
    fd.append("file", blob, "logo.png");
    await api("admin/logo", fd, true);
    await load();
    toast("Logo trocado!");
    setStatus("", "Salvo. Já está no site (pode levar até 1 minuto para aparecer).");
  } catch (err) { setStatus("error", err.message); showAlert("⚠ " + esc(err.message)); }
});
$("#logoOnly").onchange = (e) => run("admin/logo", { only: e.target.checked }, "Pronto");
$("#logoReset").onclick = () => confirm("Voltar para o logo padrão?") && run("admin/logo", { remove: true }, "Logo padrão de volta");

/* ---------- destaques ---------- */
$$("[data-upload]").forEach((input) => input.addEventListener("change", async () => {
  const f = input.files[0];
  input.value = "";
  if (!f) return;
  setStatus("busy", "Preparando a foto…");
  try {
    await document.fonts.load("500 20px Manrope").catch(() => {});
    const kind = input.dataset.upload;
    const img = await renderJpeg(await loadBitmap(f), kind === "capa" ? 2000 : 1100, 0.86, kind === "sobre" ? "ALAN" : kind === "sobre_alanna" ? "ALANNA" : "");
    setStatus("busy", "Enviando…");
    const fd = new FormData();
    fd.append("kind", input.dataset.upload);
    fd.append("file", img.blob, "foto.jpg");
    await api("admin/highlight", fd, true);
    await load();
    toast("Foto trocada!");
    setStatus("", "Salvo. Já está no site (pode levar até 1 minuto para aparecer).");
  } catch (e) {
    setStatus("error", e.message);
    showAlert("⚠ " + esc(e.message));
  }
}));
$("#alSave").onclick = () => run("admin/settings", { alanna_cargo: $("#alCargo").value, alanna_bio: $("#alBio").value }, "Texto da Alanna salvo");
$("#introSave").onclick = () => run("admin/settings", { intro_url: $("#introUrl").value }, "Vídeo de apresentação salvo");
$("#introDelete").onclick = () => confirm("Remover o vídeo de apresentação do site?") && run("admin/settings", { intro_url: "" }, "Vídeo de apresentação removido");

/* ---------- ajustes ---------- */
$("#cfgSave").onclick = () => run("admin/settings", { whatsapp: $("#cfgWhats").value, whatsapp_link: $("#cfgWaLink").value, instagram: $("#cfgInsta").value, email: $("#cfgEmail").value }, "Contatos salvos")
  .then(() => { renderConfig.done = false; renderConfig(); });
$("#pwSave").onclick = async () => {
  await run("admin/password", { current: $("#pwCur").value, next: $("#pwNew").value }, "Senha trocada");
  $("#pwCur").value = $("#pwNew").value = "";
};
$("#logout").onclick = async () => { await api("logout", {}).catch(() => {}); showLogin(); };

/* ---------- arrastar e soltar (computador) ---------- */
const drop = $("#photoDrop");
$("#photoInput").addEventListener("change", (e) => { addPhotos(e.target.files); e.target.value = ""; });
["dragenter", "dragover"].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add("is-over"); }));
["dragleave", "drop"].forEach((ev) => drop.addEventListener(ev, () => drop.classList.remove("is-over")));
drop.addEventListener("drop", (e) => { e.preventDefault(); addPhotos(e.dataTransfer.files); });
window.addEventListener("dragover", (e) => e.preventDefault());
window.addEventListener("drop", (e) => e.preventDefault());

start();
