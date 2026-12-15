# Gerador de orçamento: modelo de cálculo e questionário

> **Status:** proposta para Alan e Alanna revisarem antes da programação.
> Os números em **[colchetes]** são exemplos. Os valores reais são preenchidos no painel de gestão.

---

## 1. Regras fixas da Amizo

- **Sempre os dois.** Todo trabalho tem duas pessoas: uma na função principal e outra como segunda função.
  - Só foto: uma pessoa fotografa e a outra é **auxiliar**.
  - Foto e vídeo: uma pessoa é **fotógrafa** e a outra é **videomaker**.
  - Só vídeo: uma pessoa é **videomaker** e a outra é **auxiliar**.
- **Boudoir:** a fotógrafa é sempre a Alanna. *(Falta decidir quem faz a segunda função: veja as perguntas no fim.)*
- **Pagamento:** 50% por Pix no agendamento, junto com a assinatura do contrato. Os outros 50% na entrega.
- **Equipamento disponível:** Canon T6 (foto), Samsung S21 e S23 (vídeo 4K) e iluminação completa.
  - **Não oferecemos:** drone, fundo infinito e estúdio próprio.
  - O estúdio só entra por meio de um **parceiro** (veja o item 5).
- **Preço honesto:** nada de "a partir de". O cliente monta o pacote e vê o **total exato com cada item discriminado**.
  - A única parte que pode mudar depois é o deslocamento, quando o endereço não for informado.
  - O estúdio parceiro aparece numa linha separada, com o aviso "pago direto ao estúdio".

---

## 2. O que fica no painel (aba **Orçamentos → Valores**)

### 2.1 Valor da hora de cada pessoa em cada função

| Pessoa | Fotógrafa/o | Videomaker | Auxiliar |
|---|---|---|---|
| Alan | [R$ 150] | [R$ 150] | [R$ 60] |
| Alanna | [R$ 150] | [R$ 150] | [R$ 60] |

O valor da hora **já inclui a edição** do que é entregue naquela hora. *(Confirmar: veja a pergunta B.)*

### 2.2 Parâmetros de cada tipo de trabalho

São preenchidos uma vez para cada tipo: Eventos, Espetáculos, Retrato, Moda, Boudoir e Posicionamento profissional.

| Parâmetro | Exemplo para Eventos |
|---|---|
| Mínimo de horas | [2 h] |
| Fotos editadas por hora, **só foto** | [60] |
| Fotos editadas por hora, **foto + vídeo** | [40] (a outra pessoa está no vídeo, não ajudando na foto) |
| Reels editados por hora de captação | [1] |
| Quem é a pessoa principal por padrão | Alan / Alanna / tanto faz |
| Prazo base de entrega (dias úteis) | [10] |
| Multiplicador da hora extra | [1,2] = 20% a mais |

### 2.3 Vídeos (itens de edição, cobrados à parte da hora de captação)

| Tipo de vídeo | Duração | Valor da edição | Dias de edição |
|---|---|---|---|
| Reels / TikTok vertical | 15–60 s | [R$ 120] | [1] |
| Resumo / aftermovie | 1–3 min | [R$ 350] | [3] |
| Depoimento / entrevista | 1–5 min | [R$ 300] | [2] |
| Documental | 5–15 min | [R$ 900] | [7] |
| Bastidores | 30–90 s | [R$ 100] | [1] |

### 2.4 Extras

| Extra | Como é cobrado |
|---|---|
| Fotos extras (além das incluídas) | [R$ 15] por foto editada |
| Entrega expressa | +[30%] sobre a edição; prazo cai pela metade |
| Segunda locação no mesmo dia | +[30 min] de captação |
| Legendas no vídeo | [R$ 50] por vídeo |
| Galeria privada com senha | incluída (diferencial) |

### 2.5 Deslocamento

| Parâmetro | Valor |
|---|---|
| Endereço de saída (base) | [bairro, Goiânia] |
| Consumo do Onix Activ 2017 1.4 | [10,5 km/l com gasolina na cidade] (as fontes variam de 10,5 a 12,3) |
| Preço do litro | [R$ 6,29] (atualizar no painel) |
| Quilômetros gratuitos (ida e volta) | [20 km] |
| Taxa por hora de estrada (viagens longas) | [opcional] |

**Fórmula:** `combustível = (km de ida e volta − km gratuitos) ÷ km por litro × preço do litro`. Pedágio e estacionamento são somados à parte, se houver.

A distância é calculada pelo **OpenRouteService**, que é gratuito para o volume da Amizo e usa os mapas do OpenStreetMap.
- O Google Maps exige cadastro de cartão, por isso fica de fora enquanto o objetivo for custo zero.

---

## 3. Fórmula do total

```
horas          = máx(horas escolhidas, mínimo do tipo)
equipe         = horas × (hora da pessoa principal na função + hora da segunda pessoa na função)
hora_extra     = (hora principal + hora segunda) × multiplicador        ← mostrado como opção
fotos_incluídas = horas × fotos por hora (só foto OU foto + vídeo)
reels_incluídos = horas × reels por hora                                  ← se houver vídeo
vídeos         = soma do valor de edição dos vídeos escolhidos além dos incluídos
extras         = fotos extras + expressa + legendas + …
deslocamento   = fórmula do item 2.5
─────────────────────────────────────────────
TOTAL Amizo    = equipe + vídeos + extras + deslocamento
Sinal (50%)    = TOTAL ÷ 2   → Pix no agendamento + contrato
Restante (50%) = na entrega
Estúdio parceiro: valor do parceiro, à parte, pago direto ao estúdio
```

### Prazo de entrega automático

```
dias de edição deste trabalho = prazo base do tipo + dias de edição dos vídeos escolhidos
fila  = soma dos dias de edição ainda pendentes no calendário antes desta data
prazo = data do trabalho + máx(prazo base, fila + dias deste trabalho)   (em dias úteis)
expressa: corta o prazo pela metade, se a fila permitir
```

O prazo calculado já vai escrito no contrato.

### Exemplo (com os valores de exemplo acima)

Evento, foto + vídeo, 3 h, Alan na foto e Alanna no vídeo, 1 resumo de 2 min, 14 km de ida e volta:
- equipe = 3 × (150 + 150) = **R$ 900**
- inclui 3 × 40 = **120 fotos** + 3 × 1 = **3 reels**
- resumo = **R$ 350**
- deslocamento = 14 km, dentro dos 20 km gratuitos = **R$ 0**
- **Total R$ 1.250**: sinal de R$ 625 no Pix e R$ 625 na entrega.

---

## 4. Questionário (passo a passo no site)

O painel guarda as perguntas de cada tipo. Ao escolher o tipo, o site monta o briefing sozinho.
Cada pergunta pode ter um **efeito no preço** (somar um valor ou mudar horas) ou servir só de **briefing**.

### Etapa 1: Tipo de trabalho
Eventos · Espetáculos · Retrato · Moda · **Boudoir** · Posicionamento profissional

### Etapa 2: O que você quer receber
Só foto · Foto + vídeo · Só vídeo *(confirmar se oferecemos só vídeo: pergunta C)*

### Etapa 3: Onde
- **Ao ar livre** (endereço ou ponto de referência)
- **Estúdio parceiro** (a pessoa escolhe da lista de parceiros, com preço e fotos do estúdio)
- **No local do cliente** (casa, empresa, teatro, salão de festa)
- **Ainda não sei** (aí o deslocamento fica "a confirmar")

### Etapa 4: Vídeo (só aparece se a pessoa escolheu vídeo)
- Tipo: Reels/TikTok · Resumo/aftermovie · Depoimento · Documental · Bastidores
- Quantidade de cada tipo
- Formato: vertical (redes) · horizontal (YouTube/telão) · os dois
- Áudio: música de banco livre · música da pessoa (precisa ter direito de uso) · fala/entrevista
- Legendas: sim/não

### Etapa 5: Duração
Controle de horas a partir do mínimo do tipo. Ao lado aparece **ao vivo** o que será entregue: "≈ 120 fotos + 3 reels".

### Etapa 6: Data e horário
Calendário com os dias livres. Dia ocupado não pode ser escolhido. Aparece o prazo de entrega calculado.

### Etapa 7: Seu orçamento
Total discriminado + botão **"Quero reservar"** → pede **nome e WhatsApp** (o lead é salvo aqui, mesmo que a pessoa pare).

### Etapa 8: Briefing (perguntas do tipo, abaixo)

### Etapa 9: Dados para o contrato
- Nome completo, CPF/CNPJ, endereço, e-mail (opcional)
- Aceite da LGPD
- Leitura do contrato → aceite eletrônico (data, hora e IP registrados)

### Etapa 10: Reserva
- **PDF do contrato** e **PDF do orçamento** para baixar
- **Pix "copia e cola" + QR code** com o valor do sinal já preenchido, gerados no próprio site, sem custo e sem banco intermediário
- Botão "Enviei o Pix" → a reserva entra no painel como **aguardando confirmação**
- Vocês conferem o Pix no banco e confirmam no painel → a data fica bloqueada no calendário

---

### Briefing por tipo

Legenda: 💲 muda o preço · 📋 só briefing · ⚠️ ponto de atenção para a equipe

#### Comum a todos
- 📋 Nome do projeto/evento
- 📋 Para que vão usar as imagens? (redes sociais · site · imprensa · impresso/álbum · anúncio pago)
- 📋 Estilo de cor: natural · quente · cinematográfico · preto e branco · "confio em vocês"
- 📋 Links de referência (Instagram, Pinterest)
- 📋 Algo que **não** pode aparecer ou acontecer?
- 💲 Precisa de entrega expressa?

#### Eventos (congresso, lançamento, festa, festival, corporativo)
- 📋 Tipo de evento e número estimado de pessoas
- 📋 Programação e horários (palestras, show, brinde, parabéns)
- 📋 Momentos e pessoas que **não podem faltar** (palestrante, patrocinador, família)
- 📋 Haverá palco com iluminação própria? Telão?
- ⚠️ Contato da pessoa responsável no dia
- 💲 Precisa de fotos entregues **durante** o evento (para postar na hora)? → + auxiliar editando
- 💲 Mais de um ambiente ao mesmo tempo?
- ⚠️ Local permite flash? Há restrição de circulação?

#### Espetáculos (teatro, dança, música, performance)
- 📋 Nome do espetáculo, companhia e duração
- 📋 Cobertura: ensaio geral · estreia · temporada
- ⚠️ Pode usar flash? (normalmente não) · Pode circular pela plateia?
- 📋 Cenas-chave (mapa de cena ou roteiro, se houver)
- 💲 Fotos de divulgação posadas antes ou depois?
- 💲 Vídeo para teaser/divulgação?
- 📋 Créditos a incluir (direção, elenco, iluminação)

#### Retrato (pessoal, artistas, família)
- 📋 Quantas pessoas no retrato?
- 📋 Objetivo: perfil, divulgação, presente, portfólio artístico
- 💲 Trocas de roupa (cada troca acima de [2] → +[15 min])
- 💲 Maquiagem e cabelo? (parceiro · própria · Alanna faz *(confirmar: pergunta F)*)
- 📋 Objetos, animais ou elementos especiais

#### Moda (lookbook, campanha, editorial, passarela)
- 📋 Marca, coleção e número de looks
- 📋 Modelos: a marca traz · precisam de indicação de parceiros
- 💲 Número de looks (define as horas)
- 📋 Fundo/locação desejada (lembrete: **sem fundo infinito próprio**, só com estúdio parceiro)
- 📋 Formatos de entrega: e-commerce (fundo neutro) · editorial · redes
- 💲 Vídeo de bastidores ou de produto?
- ⚠️ Direitos de uso: tempo e mídias (anúncio pago muda o valor; ver contrato)

#### Boudoir (sempre com a Alanna)
- ⚠️ **Confirmação obrigatória de 18 anos ou mais** (documento conferido no dia)
- 📋 O que motivou o ensaio? (autoestima · presente · celebração · recomeço · outro) *(opcional)*
- 📋 Nível de exposição em que você se sente à vontade: sugestivo · lingerie · nu artístico implícito
- 📋 Partes do corpo que você ama / que prefere não destacar *(opcional, acolhedor)*
- 💲 Maquiagem e cabelo inclusos?
- 💲 Quantas produções (lingerie, camisa, lençol…)?
- 📋 Local: estúdio parceiro · hotel/Airbnb · casa da cliente
- 📋 Quer acompanhante na sessão? (sim/não)
- ⚠️ **Autorização de uso de imagem** (vai para o contrato):
  1. Não autorizo nenhum uso (só para mim)
  2. Autorizo uso **sem rosto** e sem tatuagens que identifiquem
  3. Autorizo uso total no portfólio e nas redes
- 📋 Entrega: galeria privada com senha (padrão) · álbum impresso (extra)

#### Posicionamento profissional (marca pessoal, empreendedoras, autoridade)
- 📋 Profissão/área e público que quer atingir
- 📋 Palavras que devem transmitir: autoridade · acolhimento · ousadia · elegância · leveza…
- 📋 Onde vai usar: LinkedIn · Instagram · site · palestras · imprensa
- 💲 Locações: escritório/consultório · urbano · estúdio parceiro (cada locação extra +[30 min])
- 💲 Trocas de roupa
- 💲 Vídeo de apresentação ("quem sou eu", 30–60 s) ou reels de autoridade
- 💲 Maquiagem e cabelo
- 📋 Objetos de trabalho para aparecer (livros, instrumentos, notebook)

---

## 5. Estúdio parceiro

- O cadastro do parceiro fica na aba **Parcerias** do painel: nome, endereço, valor da hora, fotos e o que inclui (fundo infinito, iluminação, camarim).
- No orçamento, a pessoa escolhe o estúdio, e ele aparece numa linha separada:
  > *Estúdio Fulano: R$ 200/h × 2 h = R$ 400 (**pago diretamente ao estúdio**).*
- **Cláusula no contrato:** a Amizo atua apenas como **facilitadora** na indicação do estúdio. A contratação, o pagamento e a responsabilidade pelo espaço são diretamente entre o cliente e o estúdio.
- A distância é calculada até o endereço do estúdio.

---

## 6. Contrato: cláusulas que o gerador preenche

*(A Alanna vai enviar o modelo. Revisamos juntos e recomendamos a validação por advogado.)*

1. Partes (dados do cliente + dados da Amizo)
2. Objeto: tipo, data, horário, local, horas, equipe e funções
3. Entregáveis: nº de fotos, vídeos (tipo/duração/formato), **prazo calculado** e forma de entrega (link do Google Drive no portal do cliente)
4. Valores: total discriminado, **50% de sinal via Pix na assinatura** e **50% na entrega**
5. Deslocamento e despesas extras
6. **Estúdio/parceiros: cláusula de facilitação** (item 5)
7. Hora extra: valor e como é autorizada no dia
8. Remarcação e cancelamento: prazos e retenção do sinal *(definir regra)*
9. Direitos autorais: a autoria é da Amizo (Lei 9.610/98), e o cliente tem licença de uso conforme a finalidade marcada
10. **Uso de imagem pela Amizo: as 3 opções** (iguais às do boudoir, valendo para todos os tipos)
11. **Boudoir:** maioridade, sigilo, armazenamento seguro, galeria privada, exclusão dos arquivos brutos após [90 dias] e proibição de compartilhamento pela equipe
12. LGPD: finalidade, guarda e exclusão dos dados pessoais
13. Caso fortuito (chuva em ensaio externo, doença) → remarcação sem custo
14. Foro

---

## 7. Depois do fechamento

| Momento | O que acontece | Custo |
|---|---|---|
| Fechou | Tela final com PDFs + Pix; o pedido entra no painel | grátis |
| Fechou | **Mensagem automática no WhatsApp para o cliente** | ⚠️ só com a API paga do WhatsApp. Sem custo: o cliente toca em "Receber no WhatsApp" e a mensagem de saudação do WhatsApp Business responde |
| Fechou | E-mail automático com os PDFs | grátis com domínio próprio + Resend (até 3 mil/mês) *(a confirmar quando houver domínio)* |
| Confirmação do Pix | Data bloqueada no calendário; o portal do cliente é liberado | grátis |
| Entrega | O link do Google Drive aparece no portal do cliente; o painel lembra de cobrar os 50% | grátis |
| Pós-entrega | Pedido de avaliação no Google + venda de fotos extras no portal | grátis |

---

## 8. Decisões de 13/12/2026 (respostas da Alanna)

**Equipe no boudoir (automático no questionário):**
- Individual ou casal de mulheres: fotografia e vídeo **somente com a Alanna**. Alan monta a luz e sai do ambiente antes de começar.
- Casal com homem: o casal escolhe se o Alan participa do registro ou não.
- O questionário pergunta "É ensaio de casal?" e, de forma discreta, "Quem participa?" (duas mulheres / há um homem). Não pede mais detalhes que isso.
- O valor do boudoir usa a hora da Alanna como fotógrafa e a do Alan como **assistente de montagem**, a mais barata, salvo quando o casal escolhe ele no registro.

**C. Só vídeo:** sim, existe. Etapa 2 passa a ter: só foto / foto + vídeo / só vídeo.

**D. Base do deslocamento:** R. 227, 527, Setor Leste Universitário, Goiânia/GO, CEP 74605-080.

**E. Cancelamento (proposta, configurável no painel):** arrependimento em 7 dias com devolução total (CDC art. 49, contratação a distância). Depois disso, a devolução do sinal é: >30 dias, 80%; 30 a 8 dias, 50%; 7 dias a 48 h, 20%; <48 h, 0%. Remarcação gratuita 1 vez avisando com 48 h (o crédito vale 6 meses).

**F. Maquiagem:** opção 1, indicar maquiadora parceira (com código de desconto). Opção 2, a Alanna maquia **com os produtos da cliente** (extra no orçamento, valor no painel).

**Edição:** continua sempre incluída, sem preço "sem edição". Ver a recomendação de pacote "entrega expressa".

**Descontos (todos no painel, com liga/desliga e limite):**
- Primeira sessão: bônus de **+5 fotos tratadas** em vez de desconto em dinheiro.
- Código de parceria: o parceiro dá uma vantagem no serviço dele, e a Amizo pode dar X% (campo `desconto_pct` do parceiro).
- Indicação de cliente: quem indica ganha fotos extras quando a pessoa indicada fecha.
- Datas comemorativas: campanhas com início, fim e % (ex.: Dia das Mulheres e Outubro Rosa no boudoir, Dia das Mães em família, novembro para posicionamento).
- Pagamento à vista do total no fechamento: 5%.
- Fechamento antecipado (mais de 60 dias antes): 5%.
- Regra de proteção: no máximo **um desconto em dinheiro** por orçamento (vale o maior), mais bônus em fotos, e um teto de 15%.

**Recebedores (2 MEIs):** cada orçamento escolhe o MEI recebedor (CNPJ + chave Pix + emissão de nota). O padrão é o MEI de quem lidera o serviço (boudoir é da Alanna). O painel mostra o acumulado do mês e do ano de cada MEI, com limite e alerta em 80%. **Validar com contador** antes de usar alternância automática.

**Comprovante do Pix:** a cliente envia o comprovante no portal e o painel avisa. Liberar as fotos é **1 toque** da Alanna depois de conferir no app do banco. Liberação 100% automática só com Pix por API de banco ou intermediador (Mercado Pago ou Asaas cobram cerca de 1%).

## 9. Decisões de 13/12/2026, segunda rodada (contrato aprovado com ajustes)

- **Foto + vídeo:** Alan faz as fotos; Alanna faz o vídeo e a direção. Só foto: um fotografa, o outro assiste. Boudoir segue a §8.
- **Fotos incluídas = faixa por hora (painel), com valores conservadores.** Exemplo inicial, 1 pessoa: só foto 15–25/h; foto+vídeo 12–20/h (ajustar). O contrato mostra "de X a Y incluídas, nunca menos que X". Acima de Y, as fotos são vendidas no portal (R$/foto no painel). **Primeira sessão: extras aprovadas grátis.**
- **Música:** 2 versões de cada vídeo: sem música e com música livre de direitos da biblioteca Meta (em alta). Para outra rede, trocar a música. Briefing pergunta o estilo musical (define o ritmo da edição).
- **Divulgação:** escolhida no orçamento **antes** de gerar o contrato, e já vem marcada. Opções: site + portfólio + todas as redes, e collab no Instagram (pede o @). Sem revogação nos ensaios comuns. No Boudoir, a retirada a pedido é mantida, por ser imagem íntima (recomendação; a Alanna pode vetar).
- **Marque e ganhe:** 5% na próxima sessão (validade de 6 meses) para quem posta marcando a Amizo. Automação: a Graph API lista os posts em que a Amizo foi marcada (`/{ig-id}/tags`); o sistema cruza com o @ do cliente e gera o cupom no portal.
- **Pagamento:** 50% reserva a data e a captação; 50% antes da entrega; arquivos só são liberados com o comprovante. Opção de 100% na assinatura com 5% de desconto.
- **Pix:** as contas são de pessoa física, então usar **chave aleatória** (não expõe CPF nem telefone), em nome do titular do MEI que assina.
- **Maquiagem:** recomendar profissional parceira. Alternativa: Alanna, com os produtos da cliente, antes e fora do horário; bônus de vídeo make-off pelo Alan; referências aprovadas pela Alanna.
- **Guarda:** link por 30 dias; backup só do material editado por 90 dias; brutos apagados 30 dias após a entrega. **Boudoir:** link de 15 dias e tudo apagado em 30 dias (segurança).
- **Edição:** suaviza a pele e tira manchas passageiras; nunca altera o formato do corpo.
- **Remarcação sem custo** por chuva, atestado médico ou local fechado; não conta como cancelamento.
- **Extras pagos:** entrega expressa, fotos extras, vídeo extra. Impressão fora por enquanto.
- **Teto MEI:** configurável no painel (Alanna informa R$ 110 mil a partir de 01/2027). Ao passarem, trocam de regime.
- **Anexo Boudoir:** só entra no contrato quando o ensaio é Boudoir.

- **Deslocamento (14/12):** sempre cobrado, sem franquia de km grátis. O sistema calcula o combustível (km ida e volta ÷ consumo do Onix × preço do litro) e mostra no contrato só a linha "Deslocamento" com o valor, sem detalhar km.

> **Atualização 15/12/2026 (decisão da Alanna):** a opção "a Alanna faz a maquiagem com os produtos da cliente" foi **retirada** (sobrecarga). Maquiagem agora: maquiadora parceira (com código de desconto) ou a cliente chega pronta. Bônus de make-off **retirado** de tudo; desconto de maquiagem só por parceria com maquiadora. No briefing, pedir que a cliente **mande fotos dos looks antes** do ensaio para personalizar luz, cenário e poses.
