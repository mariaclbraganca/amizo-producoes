# Como instalar o servidor da Amizo no Google

Leva uns 10 minutos, uma vez só. Faça logada na conta **eternos.fotobook@gmail.com**.

## 1. Criar o projeto
1. Abra **script.google.com** e clique em **Novo projeto**.
2. Clique em "Projeto sem título" e dê o nome **Amizo — Servidor**.
3. Apague tudo o que estiver no arquivo `Código.gs`.
4. Abra o arquivo `google/COLAR_NO_APPS_SCRIPT.gs` desta pasta, copie **tudo** e cole no lugar.
5. Salve com **Ctrl + S**.

## 2. Ajustar o fuso horário
1. Clique na engrenagem (**Configurações do projeto**), na barra da esquerda.
2. Em **Fuso horário**, escolha **(GMT-03:00) Horário de Brasília**.

## 3. Rodar a instalação
1. Volte ao editor (ícone `< >`).
2. No menu de funções lá em cima, escolha **instalar** e clique em **Executar**.
3. O Google pede permissão: clique em **Revisar permissões**, escolha a conta e depois **Avançado → Acessar Amizo — Servidor (não seguro) → Permitir**.
   O aviso "não seguro" aparece porque o script é seu e não passou pela loja do Google. É normal.
4. No registro de execução deve aparecer **"Pronto: pasta … e planilha … criadas no seu Drive"**.

O que é criado no seu Drive:

```
Amizo Produções — Sistema/
├── Amizo — Banco de dados   (planilha: Pessoas, Histórico, Ajustes + abas escondidas do sistema)
├── Clientes/
├── Comprovantes/
├── Contratos/
├── Portfólio/
└── Backups/
```

## 4. Dizer quem é da equipe
Na planilha, aba **Ajustes**:
- linha **admins**: e-mails com acesso total, separados por vírgula. A conta eternos já é admin sozinha.
- linha **equipe**: o e-mail do Alan e de quem mais for da equipe.
- linha **email_avisos**: para onde vão os avisos. Em branco = eternos.fotobook@gmail.com.
- linhas **pix_alanna_…** e **pix_alan_…**: chave aleatória, nome do titular e banco de cada um.
- linha **pix_recebedor**: `alanna` ou `alan`, quem recebe os Pix agora (para controlar o teto do MEI).

As chaves Pix ficam **só na planilha**. Nunca coloque no GitHub, que é público.

## 5. Publicar
1. Clique em **Implantar → Nova implantação**.
2. Na engrenagem de "Selecione o tipo", escolha **App da Web**.
3. Descrição: `v1` · Executar como: **Eu** · Quem pode acessar: **Qualquer pessoa**.
4. Clique em **Implantar** e copie a **URL do app da Web** (termina em `/exec`).
5. Mande essa URL para o Claude. Ele coloca no site e publica.

## Quando o código mudar
Cole o arquivo novo no lugar do antigo e vá em **Implantar → Gerenciar implantações → lápis → Versão: Nova versão → Implantar**.
A URL `/exec` continua a mesma.
