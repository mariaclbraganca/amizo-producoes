# Amizo Produções Audiovisuais · site e app

Site, portfólio e app instalável de uma produtora de foto e vídeo de Goiânia.
O cliente vê o trabalho, **monta o orçamento sozinho com o valor na hora**, reserva a data
e recebe as fotos num portal próprio.

**No ar:** https://amizo-producoes.pages.dev/

> Projeto de ponta a ponta feito por [@mariaclbraganca](https://github.com/mariaclbraganca):
> UX, design visual, front-end, PWA, arquitetura do back-end e publicação automática.

## O que tem

| Tela | O que faz |
|---|---|
| **Início** | Abertura em formato de *stories* (toque, deslize ou segure para pausar), manifesto, quem somos, serviços em sanfona, portfólio com filtros e visualizador em tela cheia, vídeos |
| **Orçamento** | Valor calculado na hora com a tabela de preços: tipo de ensaio, foto/vídeo, horas, **endereço pelo CEP** e deslocamento pela distância, código de parceira |
| **Reserva** | Calendário com horários, contrato, sinal no Pix com envio do comprovante e mensagem pronta para o WhatsApp |
| **Ensaio** | Briefing, fotos dos looks, referências aprovadas pela diretora, checklist e roteiro do dia |
| **Portal** | Andamento do trabalho, fotos liberadas após o pagamento, compra de fotos extras e cupom por marcação no Instagram |

As telas de reserva, ensaio e portal estão em **modo simulação** (dados de exemplo) até o back-end entrar no ar.

## Decisões de UX

- **Funciona sem mouse:** tudo responde a toque, teclado e leitor de tela (`aria-*`, foco visível, `prefers-reduced-motion`).
- **Mobile primeiro:** barra fixa com orçamento e WhatsApp, resumo do orçamento vira gaveta no celular.
- **Preço sem "a partir de":** o cliente vê o total e o que está incluso antes de falar com alguém.
- **Boudoir protegido:** nenhuma imagem exibida, ensaio conduzido só por uma mulher, nada publicado sem autorização.

## Arquitetura

```
 Cloudflare Pages                    Google Apps Script          Google Drive
┌──────────────────────────────┐    ┌────────────────────┐     ┌─────────────────────────┐
│ app/  HTML + CSS + JS puro   │───►│ servidor: regras,  │────►│ planilha = banco de     │
│ PWA instalável (manifest+sw) │JSON│ logins, avisos por │     │ dados; pastas para      │
│ amizo-producoes.pages.dev    │◄───│ e-mail e no app    │     │ fotos, comprovantes e   │
└──────────────────────────────┘    └────────────────────┘     │ contratos               │
                                                                └─────────────────────────┘
```

- **Front-end:** HTML, CSS e JavaScript sem framework, leve para celular simples.
- **PWA:** `manifest.webmanifest` + `sw.js` (rede primeiro para páginas, cache para fotos). Botão "Instalar o app" no Android e passo a passo no iPhone.
- **Publicação:** `python ferramentas/publicar.py` envia a pasta `app/` ao Cloudflare Pages com o Wrangler. As credenciais são lidas de um `.env` fora do Git e nunca aparecem na tela; o script confere que nenhum segredo foi parar nos arquivos publicados.
- **APIs públicas:** ViaCEP (endereço pelo CEP) e OpenStreetMap Nominatim (distância aproximada).
- **Back-end:** Google Apps Script (`google/COLAR_NO_APPS_SCRIPT.gs`) como servidor e uma planilha no Drive como banco de dados.
  - **Login sem senha:** código de 6 números por e-mail (10 min, 5 tentativas, 5 envios por hora) e depois um PIN de 4 a 6 números (sal + 300 rodadas de SHA-256; PINs óbvios recusados).
  - **Sessão:** token aleatório de 64 caracteres guardado só como hash; vale 3 dias, pede o PIN de novo após 8 horas, e 5 PINs errados derrubam a sessão.
  - **Papéis:** admin, equipe e cliente, cada um com a sua visão. Toda ação passa por uma tabela de permissões e por um cadeado (`LockService`).
  - **Planilha segura:** tudo gravado como texto (ninguém injeta fórmula, telefones não perdem zeros) e histórico de alterações.
  - **Testes:** `google/teste/simular.js` simula planilha, Drive, e-mail e criptografia do Google em Node.js e roda 58 checagens dos fluxos de login.

## Pastas

| Pasta | Conteúdo |
|---|---|
| `app/` | O site e o app publicados |
| `google/` | Servidor em Apps Script, instruções de instalação e testes |
| `ferramentas/publicar.py` | Publicação no Cloudflare Pages |
| `docs/design/` | Protótipos de design usados para aprovar cada tela |
| `docs/contrato/` | Modelo de contrato |
| `docs/ORCAMENTO.md` | Regras de negócio do orçamento |
| `site/`, `functions/` | Versão anterior (Cloudflare Pages), mantida como histórico |

## Segurança e privacidade

Nenhuma chave, senha, chave Pix ou dado de cliente fica neste repositório. Esses dados
ficam só no back-end. Fotos de clientes publicadas aqui têm autorização de uso.
