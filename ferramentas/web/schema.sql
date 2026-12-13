-- Banco de dados do site (Cloudflare D1)
CREATE TABLE IF NOT EXISTS categories (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS photos (
  id TEXT PRIMARY KEY,
  cat_id INTEGER NOT NULL REFERENCES categories(id),
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT '',
  tags TEXT NOT NULL DEFAULT '[]',
  w INTEGER NOT NULL,
  h INTEGER NOT NULL,
  full TEXT NOT NULL,   -- URL da ampliação (estática /img/... ou enviada /m/...)
  thumb TEXT NOT NULL,  -- URL da miniatura
  position INTEGER NOT NULL DEFAULT 0,
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS photos_cat ON photos(cat_id, position);

CREATE TABLE IF NOT EXISTS videos (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,          -- 'youtube' ou 'file'
  ref TEXT NOT NULL,           -- id do YouTube ou caminho do arquivo
  poster TEXT NOT NULL DEFAULT '',
  title TEXT NOT NULL,
  kind TEXT NOT NULL DEFAULT '',
  vertical INTEGER NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS login_attempts (
  ip TEXT NOT NULL,
  ts INTEGER NOT NULL
);

-- Formulário público de parcerias (a API também cria esta tabela sozinha, se faltar)
CREATE TABLE IF NOT EXISTS partner_leads (
  id TEXT PRIMARY KEY,
  nome TEXT NOT NULL,
  empresa TEXT NOT NULL DEFAULT '',
  area TEXT NOT NULL,
  whatsapp TEXT NOT NULL,
  cidade TEXT NOT NULL DEFAULT '',
  proposta TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'novo',   -- novo | conversando | parceiro | arquivado
  instagram TEXT NOT NULL DEFAULT '',
  codigo TEXT NOT NULL DEFAULT '',        -- código de parceria usado no orçamento
  oferta TEXT NOT NULL DEFAULT '',        -- o que o parceiro oferece aos clientes Amizo
  desconto_pct REAL NOT NULL DEFAULT 0,   -- desconto da Amizo para quem usa o código
  publico INTEGER NOT NULL DEFAULT 0,     -- 1 = aparece no site
  validade TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  ip TEXT NOT NULL DEFAULT '',
  created TEXT NOT NULL DEFAULT (datetime('now'))
);
