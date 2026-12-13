/**
 * Página inicial: entrega o index.html estático e completa, com o endereço real do site,
 * os campos que exigem URL absoluta (og:image, canonical) e os dados estruturados
 * do negócio para o Google. Funciona em qualquer domínio (.pages.dev ou próprio).
 */
const SECURITY = {
  "x-content-type-options": "nosniff",
  "x-frame-options": "DENY",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "camera=(), microphone=(), geolocation=(), payment=()",
  "strict-transport-security": "max-age=31536000; includeSubDomains",
  "content-security-policy": "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: blob: https://i.ytimg.com; media-src 'self' blob:; frame-src https://www.youtube-nocookie.com; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'",
};

export async function onRequestGet({ request, env }) {
  const res = await env.ASSETS.fetch(request);
  if (!(res.headers.get("content-type") || "").includes("text/html")) return res;
  const origin = new URL(request.url).origin;
  const ld = {
    "@context": "https://schema.org",
    "@type": "ProfessionalService",
    name: "Amizo Produções Audiovisuais",
    description: "Fotografia e vídeo em Goiânia: eventos, espetáculos, moda e retrato de posicionamento.",
    url: origin + "/",
    image: origin + "/img/capa.jpg",
    logo: origin + "/img/logo-mark.svg",
    areaServed: "Goiânia, GO",
    address: { "@type": "PostalAddress", addressLocality: "Goiânia", addressRegion: "GO", addressCountry: "BR" },
    founder: [{ "@type": "Person", name: "Alan Amizo" }, { "@type": "Person", name: "Alanna Amizo" }],
  };
  const out = new HTMLRewriter()
    .on('meta[property="og:image"]', { element(e) { e.setAttribute("content", origin + "/img/capa.jpg"); } })
    .on('link[rel="canonical"]', { element(e) { e.setAttribute("href", origin + "/"); } })
    .on("head", {
      element(e) {
        e.append(`<meta property="og:url" content="${origin}/">` +
          `<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, "\\u003c")}</script>`, { html: true });
      },
    })
    .transform(res);
  const headers = new Headers(out.headers);
  for (const [k, v] of Object.entries(SECURITY)) headers.set(k, v);
  headers.set("cache-control", "public, max-age=300");
  return new Response(out.body, { status: out.status, headers });
}
