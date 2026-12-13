# Site Amizo Produções Audiovisuais — notas técnicas

Uso do dia a dia: `../COMO USAR O PAINEL.txt`. Este arquivo é para manutenção.

## Arquitetura (Cloudflare Pages, plano gratuito, sem cartão)

| Peça | Onde | O que faz |
|---|---|---|
| Site estático | `../site/` | Página, CSS, JS, fotos iniciais (`img/`) e vídeos iniciais (`video/`) |
| Painel | `../site/admin/` | `/admin` — login por senha, fotos (marca © e EXIF aplicados no navegador), vídeos por link do YouTube, destaques, contatos. Instalável no celular (manifest) |
| API | `../functions/api/[[route]].js` | `/api/site-data` (dados públicos em JS), `/api/login`, `/api/admin/*` |
| Página inicial | `../functions/index.js` | Completa o `index.html` com URLs absolutas (og:image, canonical, og:url), dados estruturados (schema.org) e cabeçalhos de segurança |
| robots / sitemap | `../functions/robots.txt.js`, `../functions/sitemap.xml.js` | Gerados com o domínio que recebeu a visita (.pages.dev ou próprio) |
| Reserva | `../site/js/dados-reserva.js` | Cópia de `web/data_inicial.js`. Se `/api/site-data` falhar, o site usa esta galeria em vez de ficar vazio |
| Mídia enviada | `../functions/m/[[key]].js` | Serve `/m/<chave>` a partir do KV com cache longo |
| Banco | D1 `alanamizo-db` (binding `DB`) | categorias, fotos, vídeos, ajustes, senha (PBKDF2), segredo de sessão |
| Arquivos | KV (binding `MEDIA`) | fotos enviadas pelo painel (`p/<id>.jpg`, `p/<id>-t.jpg`, `s/capa-*.jpg`) |
| Config | `../wrangler.toml` | projeto `alanamizoportifolio` (alanamizo.pages.dev), ids do D1 e do KV |

Mudanças feitas no painel vão ao ar na hora (não precisa publicar).
Só é preciso publicar quando o **código** do site muda.

## Publicar código

```
cd "PORTIFOLIO ALAN"
ferramentas\node\node.exe ferramentas\cloudflare\node_modules\wrangler\bin\wrangler.js pages deploy --branch main
```

⚠ Não publique arrastando a pasta `site` no painel do Cloudflare: o envio por arrastar
não inclui a pasta `functions`, e o painel e as fotos novas param de funcionar.

## Teste local

```
wrangler d1 execute alanamizo-db --local --file ferramentas/web/schema.sql
wrangler d1 execute alanamizo-db --local --file ferramentas/web/seed.sql
wrangler pages dev --port 8788
```
Abra `http://localhost:8788/admin` (use `localhost`, não `127.0.0.1`, por causa do cookie seguro).

## Banco inicial

`web/gerar_seed.py` gera `web/seed.sql` a partir de `web/data_inicial.js` e cria uma senha nova.
⚠ Rodar o seed no banco remoto APAGA fotos, categorias e vídeos e troca a senha.

## Limites gratuitos relevantes

KV: 1 GB, 1.000 gravações/dia (cada foto = 2). D1: 5 GB. Functions: 100 mil requisições/dia.

## Histórico

`_antigo/` guarda o painel local anterior (Python), substituído pelo painel online.
Vercel Hobby foi descartada por proibir uso comercial.

## Segurança (dez/2026)

- `site/_headers`: CSP, X-Frame-Options, nosniff, Referrer-Policy, HSTS; `/admin/*` com `X-Robots-Tag: noindex`.
  Se o site passar a usar outro serviço externo (ex.: Google Fonts novo, Vimeo), libere o domínio na CSP
  em **dois lugares**: `site/_headers` e `functions/index.js`.
- Sessão e senha comparadas em tempo constante; uploads só aceitam JPEG (confere a assinatura do arquivo),
  foto até 8 MB e miniatura até 3 MB.
- Git: `.gitignore` exclui `seed.sql` (tem o hash da senha e o segredo de sessão), `.wrangler/`, Node e o acervo bruto.

## Sobre — Alanna

Foto, função e texto ficam no painel (Destaques → “Sobre — Alanna”), nas chaves `sobre_alanna`,
`alanna_cargo` e `alanna_bio` da tabela `settings`. O bloco só aparece no site quando o texto existe.
