# Diário de bordo · Amizo Produções Audiovisuais

Registro de tudo o que foi feito no site, no app e no sistema de gestão da Amizo: decisões, endereços, como manter e o que falta.
Atualizado em 15/12/2026.

---

## 1. Onde fica cada coisa

| O quê | Onde |
|---|---|
| **Site e app** (público) | https://amizo-producoes.pages.dev |
| **Entrar** (clientes e equipe) | https://amizo-producoes.pages.dev/entrar.html |
| **Servidor** (Google Apps Script, projeto "Amizo — Servidor") | conta oficial da Amizo no Google |
| **Banco de dados** | Google Drive › pasta **Amizo Produções — Sistema** › planilha **Amizo — Banco de dados** |
| **Financeiro** | mesma pasta › planilha **Amizo — Financeiro** (aba **Resumo** com os totais) |
| **Comprovantes, contratos, logos de parceiros** | subpastas da mesma pasta no Drive |
| **Código** | GitHub, repositório `mariaclbraganca/amizo-producoes` (público) |
| **Hospedagem** | Cloudflare Pages, conta da ACCA, projeto `amizo-producoes` |
| **Proposta para a Aliar Estúdios** | Área de Trabalho › pasta **Amizo Proposta** (PDFs, QR code, atalho do app) |
| **Fotos originais do portfólio 2026** | `PORTIFOLIO 2026/PORTIFOLIO 2026/` (11 subpastas; fora do GitHub) |
| **Site antigo** | alanamizo.pages.dev (outra conta do Cloudflare; ainda no ar com a versão velha) |

Custo mensal de tudo isso: **zero**. Domínio próprio (.com.br) é opcional, cerca de R$ 40 por ano no registro.br.

---

## 2. Linha do tempo

### 13/12/2026 · Rebrand e regras do negócio
- Nome novo: **Amizo Produções Audiovisuais**. Texto do Sobre da Alanna, cadastro de parceiros no painel antigo, segurança e SEO.
- Serviço **Boudoir**: conduzido só pela Alanna. O Alan só monta a luz e sai. Casal com homem: o casal escolhe se o Alan participa.
- Bloco **Nosso compromisso**: espaço seguro e inclusivo para mulheres e para todos os corpos.
- **Modelo de contrato** (`docs/contrato/contrato-modelo.html`) e regras do orçamento (`docs/ORCAMENTO.md`): autorização de publicação, armazenamento, edição só de pele, remarcação por chuva, cancelamento.

### 14/12 e 15/12/2026 · Design novo, sistema e publicação
- **Design "Luz com atitude"** (preto, dourado e marfim; fontes Syne, Instrument Serif e Manrope):
  - abertura em formato de *stories*, com **3 segundos por foto**;
  - frase **"Não é sobre posar. É sobre se apropriar de quem você é."**;
  - blocos **Alanna (quem dirige)** e **Alan (quem ilumina)**;
  - serviços em sanfona;
  - portfólio com filtros e tela cheia;
  - seção de vídeos.
- **Telas da jornada da cliente**: Orçamento → Reserva → Ensaio → Portal.
- **Maquiagem**: a Alanna não maquia mais. Só maquiadora parceira, ou a cliente chega pronta. O bônus de make-off saiu de tudo.
- **Looks**: a cliente manda fotos dos looks antes do ensaio.
- **Portfólio 2026**: as 128 fotos foram separadas em 11 pastas. Entraram 62 no site:
  - 56 novas;
  - as 6 de gastronomia;
  - 1 das aias.
  
  Os 4 vídeos antigos foram mantidos. A foto da Alanna é a de vestido preto e lenço vermelho.
- **Orçamento** com a Tabela de preços 2026, **endereço pelo CEP** e **combustível sempre cobrado**.
- **Publicação**: primeiro no GitHub Pages; depois, a pedido, no **Cloudflare Pages da conta da ACCA**, igual ao apoio-sylvio. O endereço antigo do GitHub redireciona para o novo.
- **App instalável** (PWA): botão de instalar no Android e passo a passo no iPhone. Atualiza sozinho quando o site muda.
- **Servidor no Google** (Apps Script + Drive), no modelo do sistema do Sylvio:
  - **Login sem senha**: código de 6 números no e-mail e depois um PIN.
  - **Conta oficial da equipe**: perfis **Alanna, Alan e Aruã**, cada um com o próprio PIN. O sistema registra quem aprovou cada Pix e quem lançou cada despesa.
  - **Clientes**: o próprio e-mail. No primeiro acesso, nome, WhatsApp e PIN.
- **Painel de gestão**:
  - **Preços** editáveis;
  - **Ensaios**;
  - **Pix**: aprovar ou recusar o comprovante, e a cliente é avisada por e-mail;
  - **Financeiro**: ganhos, investimentos, despesas e projeção;
  - **teto do MEI**: R$ 81 mil, editável, com alerta em 80%;
  - **Parceiros**;
  - **Pessoas**;
  - **Avisos**.
- **Pix alternado** entre o MEI da Alanna e o do Alan a cada ensaio. Perto do teto, o próximo Pix vai para quem tem folga.
- **Parceiros** (estúdio, maquiadora…): cadastrados no painel, aparecem na página principal, no orçamento (com o código de desconto, WhatsApp, Instagram e site) e na escolha da maquiadora.
- **Reserva pelo site**: pede o e-mail, porque é com ele que a cliente acompanha o ensaio. Depois do cadastro, o ensaio é reservado sozinho, sem perder o orçamento.
- **Contatos oficiais**: WhatsApp Business (62) 99976-8286 e Instagram **@amizoaudiovisual**.
- **Revisão do celular**:
  - topo sem cortes;
  - barra de baixo com o orçamento, o WhatsApp e o Instagram;
  - títulos e espaços ajustados.
- **Proposta para a Aliar Estúdios**: apresentação em 12 slides e PDF de 6 páginas, com a identidade da Amizo e QR code do site.
- **15/12, fim do dia**: a Alanna entrou no painel pela conta oficial, perfil **Alanna**. **Sistema funcionando.**
- **Entrar só com o PIN**:
  - o **código por e-mail** é só no **primeiro acesso**;
  - depois, basta o e-mail e o PIN;
  - na conta oficial, o app pergunta **"Quem é você?"** e cada pessoa digita o próprio PIN;
  - 5 PINs errados bloqueiam a entrada por PIN, e a pessoa volta a entrar pelo código no e-mail.
- **Portfólio e vídeos pelo painel** (aba **Portfólio**):
  - fotos enviadas do celular ou do computador, várias de uma vez, com a marca © aplicada no próprio aparelho, e publicadas no Drive;
  - categoria, ordem, ocultar e ★ para escolher as fotos da abertura;
  - vídeos por arquivo (até 25 MB) ou por link do YouTube, do Instagram ou do Drive.
- **Portfólio completo do 2026**: **122 fotos**. Ficaram de fora as 4 das aias com bandeira de partido e as 2 fotos da Alanna, que são do "Quem dirige". O total no site é de 129 fotos, contando as 6 de gastronomia e a das aias que já estava no site.
- **Dia dos Direitos Humanos** (homenagens, promovido pelo vereador Fabrício Rosa): era "Sementes de Proteção Popular", ganhou o título certo e entrou na abertura.
- **Avisos no celular** nos dois painéis: botão **"Ativar avisos neste aparelho"**. O Google decide quem avisar e o carteiro no Cloudflare (`app/functions/api/push.js`) entrega. Foi testado com um celular simulado e no ar.
- **Ensaio de cliente que não veio pelo site** (painel › Ensaios › "Novo ensaio"), com o valor e o quanto já foi pago, lançados no financeiro.
- **Entrega das fotos**:
  - fotos em alta numa **pasta privada** do Drive por ensaio;
  - antes do pagamento, a cliente vê só a prévia com marca;
  - **pagou tudo, libera sozinho** e avisa a cliente por e-mail e no celular; também há o botão "Liberar agora";
  - a cliente vê e baixa em "Minhas fotos".

---

## 3. Decisões de negócio

| Assunto | Decisão |
|---|---|
| Preços (tabela 2026) | Foto 1 h R$ 220 · 2 h R$ 420 · hora extra R$ 220 · vídeo curto R$ 220/h · foto + vídeo R$ 330/h · evento R$ 330/h, mínimo 2 h · vídeo extra R$ 150. Tudo editável no painel. |
| Combustível | Sempre cobrado: km de ida e volta ÷ 9 km/l × preço do litro (R$ 6,89). Editável. |
| Pagamento | 50% para reservar e 50% na entrega. Entrega em até 5 dias úteis. Vídeos sem música. |
| Pix | Chaves aleatórias da Alanna e do Alan (Nubank), guardadas **só** na planilha. O recebedor alterna a cada ensaio. |
| Teto do MEI | R$ 81.000 por pessoa, alerta em 80%. Sobe no painel quando a lei mudar. |
| Equipe | Sempre pela conta oficial. Perfis Alanna, Alan e Aruã, cada um com o próprio PIN. Em eventos, a Alanna dirige e o Alan fotografa. |
| Cadastro pelo site | Só clientes. |
| Parcerias reais | Associação Cultura, Cidade e Arte e Agência Autonomia com Elas. Novas parcerias entram pelo painel. |
| Proposta para estúdios | Indicação cruzada com códigos de desconto, sem comissão e sem exclusividade, teste de 90 dias. Site + app: R$ 2.000, ou R$ 1.000 fechando a parceria, com 15 dias de ajustes. |

---

## 4. Como o sistema funciona

```
Celular / navegador          Cloudflare Pages (ACCA)            Google (conta oficial da Amizo)
┌──────────────────┐        ┌──────────────────────────┐       ┌───────────────────────────────┐
│ App (PWA)        │ HTTPS  │ amizo-producoes.pages.dev│       │ Apps Script = servidor         │
│ HTML + CSS + JS  │◄──────►│ pasta app/ do GitHub     │       │ login, regras, avisos, e-mail  │
└────────┬─────────┘        └──────────────────────────┘       │ Planilhas = banco de dados     │
         │  POST JSON (entrar, orçamento, Pix, financeiro…)     │ Drive = comprovantes e logos   │
         └─────────────────────────────────────────────────────►└───────────────────────────────┘
```

Pastas do projeto:
- `app/`: o site e o app publicados.
- `google/COLAR_NO_APPS_SCRIPT.gs`: o servidor inteiro.
- `google/teste/simular.js`: simula o Google e roda **233 checagens**.
- `google/segredos/`: as chaves Pix, que só vão para o Google e **nunca** para o GitHub.
- `ferramentas/publicar.py`: publica o site.
- `ferramentas/atualizar_servidor.sh`: roda os testes e atualiza o servidor, sem mudar o endereço.
- `docs/`: protótipos de design, contrato, regras do orçamento e este diário.

---

## 5. Como fazer

| Tarefa | Como |
|---|---|
| Mudar preços, combustível ou cupons | Painel › **Preços** › Salvar. O site muda na hora. |
| Pôr ou tirar fotos e vídeos | Painel › **Portfólio**. ★ coloca a foto na abertura; ↑ ↓ mudam a ordem; Ocultar tira do site sem apagar. |
| Entregar fotos de uma cliente | Pessoas › cadastrar a cliente → Ensaios › Novo ensaio (se não veio pelo site) → 📷 Fotos › Enviar fotos → Liberar. |
| Cadastrar um parceiro | Painel › **Parceiros**. Aparece no site na hora. "Tirar do site" desliga sem apagar. |
| Aprovar um Pix | Painel › **Pix** › Ver comprovante › conferir no banco › **Aprovar** ou **Recusar** (com o motivo). |
| Lançar ganho, investimento ou despesa | Painel › **Financeiro** › Novo lançamento. Um lançamento errado é **anulado**, nunca apagado. |
| Mudar o teto do MEI | Painel › Financeiro › "Mudar o teto do MEI". |
| Entrar alguém novo na equipe | Planilha › aba **Ajustes** › linha `perfis_equipe`: acrescente o nome. A pessoa cria o PIN no primeiro acesso. Para tirar alguém, apague o nome e o acesso acaba na hora. |
| Entrar | E-mail › PIN (na conta oficial: escolher quem é › PIN). Só o primeiro acesso pede o código no e-mail. |
| Esqueci o PIN | Tela de entrar › "Esqueci o PIN" › código no e-mail › PIN novo. A equipe recebe um aviso. |
| Publicar uma mudança no site | (técnico) `python ferramentas/publicar.py` |
| Atualizar o servidor | (técnico) `sh ferramentas/atualizar_servidor.sh "descrição"`. Só publica se as 233 checagens passarem. |
| Mudar a estrutura da planilha | (técnico) aumentar `ESQUEMA` no servidor: a planilha se completa sozinha, sem apagar nada. |

---

## 6. Segurança

- O GitHub é **público**. Nunca vão para ele: chaves Pix, senhas, tokens, dados de clientes e fotos de boudoir.
- As chaves Pix ficam só na planilha e só aparecem para quem está logado. A cliente vê apenas a chave do próprio ensaio.
- Os códigos, os PINs e as sessões são guardados só como *hash*, nunca o número em si. Os PINs usam sal e 300 rodadas de SHA-256.
- Tudo o que entra na planilha é gravado como texto, para ninguém injetar fórmula.
- Nada é apagado: lançamentos são anulados e as mudanças ficam na aba **Histórico**.

---

## 7. Problemas encontrados e como foram resolvidos

| Problema | Solução |
|---|---|
| O GitHub recusou a publicação automática, por falta de permissão | Publicação pelo ramo `gh-pages` e depois pelo Cloudflare. |
| A publicação no Cloudflare pegou as configurações do site antigo | O script publica de dentro da pasta `app/`. |
| Um PIN recusado gastava o passe do cadastro | O passe só é gasto quando o PIN é aceito. |
| Um perfil tirado da lista continuava com acesso | O acesso é conferido a cada pedido e cai na hora. |
| Código do e-mail "não validado" | A planilha guardava o apóstrofo de proteção junto do texto. A leitura agora tira esse apóstrofo. |
| "Algo deu errado" no acesso da equipe | A planilha tinha sido criada antes da aba Perfis. Criada a atualização automática da estrutura. |
| Login do Google travado em "Waiting for authorization" | Pop-up bloqueado pelo navegador. Solução: liberar pop-ups ou autorizar pelo editor. |
| Topo cortado no celular | Revisão completa da tela do celular. |

---

## 8. Pendências

2. **Briefings personalizáveis** por tipo de ensaio.
4. **Compra de fotos extras** pelo portal.
5. **Contrato gerado automaticamente** com as escolhas do orçamento. A Alanna ainda precisa revisar o modelo.
6. **Cupom de 5% por marcação no Instagram**: automático para perfis públicos, com envio de print para os privados.
7. Trocar a **foto do Alan** por uma em alta resolução.
8. Decidir com a Aliar os **descontos** e o **prazo de entrega** do site.
9. Tirar do ar o **site antigo** (alanamizo.pages.dev), o que exige o login daquela conta do Cloudflare.
