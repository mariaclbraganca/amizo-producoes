/** Entrega as fotos enviadas pelo painel (guardadas no KV), com cache longo na borda. */
export async function onRequestGet({ request, env, params, waitUntil }) {
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  const key = (params.key || []).join("/");
  const { value, metadata } = await env.MEDIA.getWithMetadata(key, { type: "stream" });
  if (!value) return new Response("Não encontrado", { status: 404 });
  const res = new Response(value, {
    headers: {
      "content-type": metadata?.type || "image/jpeg",
      "cache-control": "public, max-age=31536000, immutable",
      "x-content-type-options": "nosniff",
    },
  });
  waitUntil(cache.put(request, res.clone()));
  return res;
}
