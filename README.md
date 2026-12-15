# Amizo Produções Audiovisuais · site e app

Site, portfólio e app instalável de uma produtora de foto e vídeo de Goiânia.
O cliente vê o trabalho, **monta o orçamento sozinho com o valor na hora**, reserva a data
e recebe as fotos num portal próprio.

**No ar:** https://mariaclbraganca.github.io/amizo-producoes/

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
 GitHub Pages (este repositório)     Google Apps Script          Google Drive
┌──────────────────────────────┐    ┌────────────────────┐     ┌─────────────────────────┐
│ app/  HTML + CSS + JS puro   │───►│ servidor: regras,  │────►│ planilha = banco de     │
│ PWA instalável (manifest+sw) │JSON│ logins, avisos por │     │ dados; pastas para      │
│ publicado no ramo gh-pages   │◄───│ e-mail e no app    │     │ fotos, comprovantes e   │
└──────────────────────────────┘    └────────────────────┘     │ contratos               │
                                                                └─────────────────────────┘
```

- **Front-end:** HTML, CSS e JavaScript sem framework, leve para celular simples.
- **PWA:** `manifest.webmanifest` + `sw.js` (rede primeiro para páginas, cache para fotos). Botão "Instalar o app" no Android e passo a passo no iPhone.
- **Publicação:** a pasta `app/` vai para o ramo `gh-pages`, que o GitHub Pages serve (`git subtree push --prefix app origin gh-pages`).
- **APIs públicas:** ViaCEP (endereço pelo CEP) e OpenStreetMap Nominatim (distância aproximada).
- **Back-end (próxima etapa):** Google Apps Script como servidor e Google Drive/Planilhas como banco de dados, com login da equipe e dos clientes em visões diferentes.

## Pastas

| Pasta | Conteúdo |
|---|---|
| `app/` | O site e o app publicados |
| `docs/design/` | Protótipos de design usados para aprovar cada tela |
| `docs/contrato/` | Modelo de contrato |
| `docs/ORCAMENTO.md` | Regras de negócio do orçamento |
| `site/`, `functions/` | Versão anterior (Cloudflare Pages), mantida como histórico |

## Segurança e privacidade

Nenhuma chave, senha, chave Pix ou dado de cliente fica neste repositório. Esses dados
ficam só no back-end. Fotos de clientes publicadas aqui têm autorização de uso.
