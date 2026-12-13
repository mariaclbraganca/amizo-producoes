/* Conteúdo e contatos vêm de /api/site-data, editados pelo painel em /admin.
   Não edite aqui: use o painel. */
function boot() {
const SITE = window.SITE || {};
const CATEGORIES = window.CATEGORIES || [], PHOTOS = window.PHOTOS || [], VIDEOS = window.VIDEOS || [];
const CONFIG = SITE.contact || {};
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// fotos da capa e do "Sobre" trocadas pelo painel
if (SITE.capa) document.querySelector(".hero-media img").src = SITE.capa;
if (SITE.sobre) document.querySelector(".about-media img").src = SITE.sobre;

// logo trocado pelo painel
if (SITE.logo) {
  const brand = document.querySelector(".nav .brand, header .brand");
  const img = brand && brand.querySelector("img");
  if (img) {
    img.src = SITE.logo;
    img.removeAttribute("width"); img.removeAttribute("height");
    if (SITE.logoOnly) { brand.classList.add("logo-full"); img.alt = "Amizo Produções Audiovisuais"; [...brand.childNodes].forEach((n) => n !== img && n.remove()); }
  }
}

// parceiros divulgados (vêm do painel)
const PARTNERS = window.PARTNERS || [];
const pshow = document.getElementById("partnerShow");
if (pshow && PARTNERS.length) {
  pshow.querySelector("ul").innerHTML = PARTNERS.map((p) => `<li>
    <strong>${esc(p.nome)}</strong><small>${esc(p.area)}</small>
    ${p.oferta ? `<p>${esc(p.oferta)}${p.codigo ? ` com o código <b>${esc(p.codigo)}</b>` : ""}</p>` : ""}
    ${p.instagram ? `<a href="https://instagram.com/${encodeURIComponent(p.instagram)}" target="_blank" rel="noopener">@${esc(p.instagram)}</a>` : ""}
  </li>`).join("");
  pshow.hidden = false;
}

/* ---------- Sobre: Alanna (texto e foto vêm do painel) ---------- */
// o texto padrão está no HTML; o painel pode trocar função, texto e foto
const alanna = SITE.alanna || {};
const abox = document.getElementById("aboutAlanna");
if (alanna.cargo) abox.querySelector('[data-f="cargo"]').textContent = alanna.cargo;
if (alanna.bio) abox.querySelector('[data-f="bio"]').innerHTML = alanna.bio.split(/\n\s*\n/).map((t) => `<p>${esc(t.trim())}</p>`).join("");
if (alanna.foto) {
  abox.querySelector("img").src = alanna.foto;
  abox.querySelector(".about-media").hidden = false;
  abox.classList.remove("no-photo");
}

const LABELS = Object.fromEntries(CATEGORIES.map((c) => [c.slug, c.label]));

/* ---------- galeria ---------- */
const gallery = document.getElementById("gallery");
const tiles = PHOTOS.map((p, i) => {
  const btn = document.createElement("button");
  btn.className = "tile";
  btn.dataset.serie = p.serie;
  btn.dataset.index = i;
  btn.setAttribute("aria-label", `${p.title} — ${p.kind}`);
  btn.innerHTML = `
    <img src="${esc(p.thumb)}" width="${p.w}" height="${p.h}" loading="lazy" decoding="async"
         alt="${esc(p.title)}, ${esc(p.kind.toLowerCase())} — Amizo Produções Audiovisuais">
    <span class="cap"><strong>${esc(p.title)}</strong><span>${esc(p.kind)}</span></span>`;
  return btn;
});

// mosaico: preenche em ordem de leitura, sempre na coluna mais curta
let visible = tiles;
let colCount = 0;
function layout(force) {
  const n = window.innerWidth < 640 ? 1 : window.innerWidth < 1000 ? 2 : 3;
  if (n === colCount && !force) return;
  colCount = n;
  const cols = Array.from({ length: n }, () => {
    const c = document.createElement("div");
    c.className = "gallery-col";
    return c;
  });
  const heights = new Array(n).fill(0);
  visible.forEach((t) => {
    const p = PHOTOS[t.dataset.index];
    const i = heights.indexOf(Math.min(...heights));
    cols[i].appendChild(t);
    heights[i] += p.h / p.w;
  });
  gallery.replaceChildren(...cols);
}
layout();
window.addEventListener("resize", () => layout());

const filters = document.getElementById("filters");
CATEGORIES.forEach((c) => {
  const b = document.createElement("button");
  b.dataset.filter = c.slug;
  b.textContent = c.label;
  filters.appendChild(b);
});

function applyFilter(f) {
  const btn = filters.querySelector(`[data-filter="${f}"]`) || filters.firstElementChild;
  filters.querySelector(".is-active").classList.remove("is-active");
  btn.classList.add("is-active");
  f = btn.dataset.filter;
  visible = tiles.filter((t) => {
    const p = PHOTOS[t.dataset.index];
    return f === "all" || p.serie === f || (p.tags || []).includes(f);
  });
  visible.forEach((t) => t.classList.add("is-in"));
  layout(true);
}
filters.querySelectorAll("button").forEach((b) => b.addEventListener("click", () => applyFilter(b.dataset.filter)));
document.querySelectorAll("[data-goto]").forEach((a) => a.addEventListener("click", () => applyFilter(a.dataset.goto)));

/* ---------- vídeos ---------- */
const filmGrid = document.getElementById("filmGrid");
const ytEmbed = (id) => `https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0&modestbranding=1&playsinline=1`;
VIDEOS.forEach((v) => {
  const fig = document.createElement("figure");
  fig.className = "film-item" + (v.vertical ? "" : " film-wide");
  const caption = `<figcaption><strong>${esc(v.title)}</strong><span>${esc(v.kind)}</span></figcaption>`;
  if (v.type === "youtube") {
    // carrega o player do YouTube só ao clicar (site mais leve)
    fig.innerHTML = `
      <button class="yt" aria-label="Assistir ${esc(v.title)}"><img src="${esc(v.poster)}" alt="" loading="lazy"><span class="yt-play">▶</span></button>
      ${caption}`;
    fig.querySelector(".yt").addEventListener("click", (e) => {
      e.currentTarget.outerHTML = `<iframe class="yt" src="${ytEmbed(v.ref)}" title="${esc(v.title)}"
        allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    }, { once: true });
  } else {
    fig.innerHTML = `
      <video controls preload="none" playsinline controlslist="nodownload" poster="${esc(v.poster)}">
        <source src="${esc(v.ref)}" type="video/mp4">
      </video>
      ${caption}`;
  }
  filmGrid.appendChild(fig);
});
if (!VIDEOS.length) document.getElementById("filme").hidden = true;

/* ---------- lightbox ---------- */
const lb = document.getElementById("lightbox");
const lbImg = document.getElementById("lbImg");
const lbCap = document.getElementById("lbCap");
let current = 0;

function show(pos) {
  current = (pos + visible.length) % visible.length;
  const p = PHOTOS[visible[current].dataset.index];
  lbImg.src = p.full;
  lbImg.alt = `${p.title}, ${p.kind}`;
  lbCap.innerHTML = `<strong>${esc(p.title)}</strong>${esc(LABELS[p.serie])}${p.kind ? " · " + esc(p.kind) : ""}`;
  // pré-carrega a próxima
  const next = PHOTOS[visible[(current + 1) % visible.length].dataset.index];
  new Image().src = next.full;
}
function open(tile) {
  show(visible.indexOf(tile));
  lb.hidden = false;
  document.body.style.overflow = "hidden";
  lb.querySelector(".lb-close").focus();
}
function close() {
  lb.hidden = true;
  document.body.style.overflow = "";
  visible[current]?.focus();
}
tiles.forEach((t) => t.addEventListener("click", () => open(t)));
lb.querySelector(".lb-close").addEventListener("click", close);
lb.querySelector(".lb-prev").addEventListener("click", () => show(current - 1));
lb.querySelector(".lb-next").addEventListener("click", () => show(current + 1));
lb.addEventListener("click", (e) => { if (e.target === lb) close(); });
document.addEventListener("keydown", (e) => {
  if (lb.hidden) return;
  if (e.key === "Tab") { // mantém o foco dentro do lightbox
    const f = [...lb.querySelectorAll("button")];
    const i = f.indexOf(document.activeElement);
    e.preventDefault();
    f[(i + (e.shiftKey ? -1 : 1) + f.length) % f.length].focus();
  }
  if (e.key === "Escape") close();
  if (e.key === "ArrowLeft") show(current - 1);
  if (e.key === "ArrowRight") show(current + 1);
});
let touchX = null;
lb.addEventListener("touchstart", (e) => { touchX = e.touches[0].clientX; }, { passive: true });
lb.addEventListener("touchend", (e) => {
  if (touchX === null) return;
  const dx = e.changedTouches[0].clientX - touchX;
  if (Math.abs(dx) > 50) show(current + (dx < 0 ? 1 : -1));
  touchX = null;
});

/* ---------- animações de entrada ---------- */
const io = new IntersectionObserver((entries) => {
  entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add("is-in"); io.unobserve(en.target); }
  });
}, { rootMargin: "0px 0px -8% 0px" });
document.querySelectorAll(".tile, .reveal").forEach((el) => io.observe(el));

/* ---------- navegação ---------- */
const nav = document.getElementById("nav");
const toggle = nav.querySelector(".nav-toggle");
const onScroll = () => nav.classList.toggle("is-solid", window.scrollY > 40);
window.addEventListener("scroll", onScroll, { passive: true });
onScroll();
toggle.addEventListener("click", () => {
  const isOpen = nav.classList.toggle("is-open");
  toggle.setAttribute("aria-expanded", isOpen);
});
nav.querySelectorAll(".nav-links a").forEach((a) =>
  a.addEventListener("click", () => { nav.classList.remove("is-open"); toggle.setAttribute("aria-expanded", false); })
);

/* ---------- WhatsApp com etiqueta de origem ----------
   Cada botão manda uma mensagem pronta com um código entre colchetes.
   No WhatsApp Business, o código mostra de onde a pessoa veio e qual etiqueta aplicar. */
const WA_MSG = {
  contato: "Olá, Amizo Produções! Vim pelo site e quero saber mais. [SITE-CONTATO]",
  orcamento: "Olá, Amizo Produções! Vim pelo site e quero um orçamento. [SITE-ORCAMENTO]",
  parceria: "Olá, Amizo Produções! Vim pelo site e quero conversar sobre parceria. [SITE-PARCERIA]",
};
const waHref = (origem) => CONFIG.whatsapp
  ? `https://wa.me/${CONFIG.whatsapp}?text=${encodeURIComponent(WA_MSG[origem] || WA_MSG.contato)}`
  : CONFIG.whatsappLink || "";
document.querySelectorAll("[data-wa]").forEach((a) => {
  const href = waHref(a.dataset.wa);
  if (!href) return;
  a.href = href; a.target = "_blank"; a.rel = "noopener";
});

/* ---------- contato ---------- */
const links = document.getElementById("contactLinks");
const contacts = [
  (CONFIG.whatsapp || CONFIG.whatsappLink) && { label: "WhatsApp", href: waHref("contato"), gold: true },
  CONFIG.instagram && { label: "Instagram", href: `https://instagram.com/${CONFIG.instagram}` },
  CONFIG.email && { label: "E-mail", href: `mailto:${CONFIG.email}` },
].filter(Boolean);
contacts.forEach((c) => {
  const a = document.createElement("a");
  a.className = `btn ${c.gold ? "btn-gold" : "btn-ghost"}`;
  a.href = c.href;
  a.textContent = c.label;
  if (!c.href.startsWith("mailto")) { a.target = "_blank"; a.rel = "noopener"; }
  links.appendChild(a);
});

/* ---------- parcerias: formulário ---------- */
const pf = document.getElementById("partnerForm");
const pmsg = document.getElementById("partnerMsg");
pf.addEventListener("submit", async (e) => {
  e.preventDefault();
  pmsg.className = "form-msg wide";
  if (!pf.checkValidity()) {
    pmsg.classList.add("is-error");
    pmsg.textContent = "Preencha nome, área, WhatsApp e marque a autorização.";
    pf.reportValidity();
    return;
  }
  const btn = pf.querySelector('[type="submit"]');
  btn.disabled = true;
  pmsg.textContent = "Enviando…";
  try {
    const data = Object.fromEntries(new FormData(pf));
    const r = await fetch("/api/parceria", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || "Não foi possível enviar agora.");
    pf.reset();
    pmsg.textContent = "Recebemos! Vamos responder pelo WhatsApp em breve.";
  } catch (err) {
    pmsg.classList.add("is-error");
    pmsg.textContent = err.message + " Se preferir, fale com a gente pelo WhatsApp.";
  } finally {
    btn.disabled = false;
  }
});

/* ---------- vídeo de apresentação (quando existir) ---------- */
const intro = document.getElementById("intro");
const introFrame = intro.querySelector(".intro-frame");
if (window.SITE?.heroVideo?.yt) {
  const btn = document.getElementById("introBtn");
  btn.hidden = false;
  document.querySelector(".scroll-cue")?.remove(); // ocuparia o mesmo espaço do botão
  btn.addEventListener("click", () => {
    introFrame.innerHTML = `<iframe src="${ytEmbed(SITE.heroVideo.yt)}" title="Apresentação — Amizo Produções Audiovisuais"
      allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>`;
    intro.hidden = false;
    document.body.style.overflow = "hidden";
  });
  const closeIntro = () => {
    introFrame.innerHTML = ""; // para o vídeo
    intro.hidden = true;
    document.body.style.overflow = "";
  };
  intro.querySelector(".lb-close").addEventListener("click", closeIntro);
  intro.addEventListener("click", (e) => { if (e.target === intro) closeIntro(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !intro.hidden) closeIntro(); });
}

/* ---------- proteção básica das imagens ---------- */
document.addEventListener("contextmenu", (e) => {
  if (e.target.closest("img, video")) e.preventDefault();
});

document.getElementById("year").textContent = new Date().getFullYear();
}

// Se a API falhar (banco fora do ar), usa a cópia de reserva para o site não ficar vazio.
if (window.PHOTOS && window.CATEGORIES) boot();
else {
  const s = document.createElement("script");
  s.src = "/js/dados-reserva.js";
  s.onload = s.onerror = boot;
  document.head.appendChild(s);
}
