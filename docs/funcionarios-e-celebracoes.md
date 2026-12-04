# Funcionários, celebrações e agenda

## A ideia

Antes, cada data era cadastrada uma a uma: "aniversário da Maria, 15/03". Agora são três
peças:

| Peça | O que é | Exemplo |
|---|---|---|
| **Funcionário** | a pessoa e as datas dela | Beatriz Monteiro · nascimento 17/11/1993 · admissão 10/05/2021 · Hobby: fotografia |
| **Celebração** | uma regra que vale para todos | "Aniversário": todo ano na Data de Nascimento, às 09:00, no canal Geral |
| **Anúncio** | uma data sem pessoa | "Dia da Consciência Negra": todo 20/11, às 10:00 |

A **Agenda** junta as três: para cada celebração ativa e cada funcionário que tem a data, calcula
os dias em que ela acontece. O agendador publica o que é de hoje, no horário de cada uma.

```text
Funcionários ──┐
               ├──► Agenda (ocorrências) ──► agendador (a cada 5 min) ──► Teams
Celebrações ───┤
Anúncios ──────┘
```

## Funcionários (`/funcionarios`)

- Colunas fixas: **Nome**, **Data de Nascimento**, **Admissão**, **Cargo**. Também guardam e-mail
  e o Object ID da Microsoft (o "@" ao lado do nome = será @mencionado).
- **Colunas extras** criadas pelo admin, do tipo Texto (ex.: Hobby) ou Data (ex.: Data da promoção).
  Cada coluna vira um marcador no texto (`{Hobby}`); as de data podem ser o "campo de data" de
  uma celebração.
- Datas: `17/11/1993`, ou `17/11` quando não se sabe o ano (só faz sentido no nascimento). A
  Admissão precisa do ano.
- Edita-se direto na tabela: ao sair do campo, só aquele valor é salvo.
- Para encher a tabela: **Sincronizar com a Microsoft** ([sincronizacao-microsoft.md](sincronizacao-microsoft.md))
  ou **Importar planilha**.
- Apagar um funcionário que veio da Microsoft o coloca em `directory_sync_exclusion`: a
  sincronização não o traz de volta.
- Ninguém entra na tabela sozinho ao logar ou ao cadastrar um admin: só pela sincronização
  (botão ou automática, se ligada), pela planilha ou pelo "+ Novo funcionário".
- **Backups:** antes de sincronizar, importar planilha, apagar um funcionário ou apagar uma
  coluna, o servidor guarda uma cópia da tabela (pessoas com o mesmo id, colunas extras e a
  lista de "apagados") em `employee_backup`. O botão **Backups** lista os 20 mais recentes, cria
  um na hora e **restaura**: quem entrou depois sai, quem saiu volta e o que foi editado volta
  ao valor antigo. A tabela de antes da restauração vira um backup novo, para desfazer.
  - Edições célula a célula não geram backup (seriam muitos); use "Criar backup agora" antes
    de uma rodada grande de edições.
  - Não restaura se uma celebração usa uma coluna criada depois do backup (ela ficaria sem data).
  - Quem é apagado pela restauração perde o histórico de posts: se a pessoa já teve a
    celebração publicada hoje e for restaurada depois, pode sair de novo.

## Celebrações (`/celebracoes`)

Quatro **padrão** são criadas sozinhas para cada empresa (podem ser editadas e pausadas, não excluídas):

| Celebração | Regra | Campo | Situação inicial |
|---|---|---|---|
| 🎂 Aniversário | todo ano | Data de Nascimento | ativa |
| 🏅 Anos de empresa | todo ano, a partir de 1 ano | Admissão | ativa |
| 👋 Boas-vindas | uma vez, 0 dias depois | Admissão | ativa |
| 🚀 Fim da experiência (90 dias) | uma vez, 90 dias depois | Admissão | pausada |

Cada celebração tem:

- **Quando postar:** regra (*todo ano na data* ou *uma vez, N dias depois*), campo de data,
  "a partir de (anos)" e "só marcos" (ex.: `5, 10, 15`).
- **Onde postar:** equipe e canal (ou todos os canais configurados) e o **horário**.
- **Mensagem:** texto-base com marcadores.
- **Estilo da IA** (cada celebração tem o seu): IA ligada ou desligada, tamanho da mensagem
  (curto, médio, longo), tons sorteados a cada publicação e orientações. O botão
  **Gerar exemplo com IA** mostra uma mensagem com o estilo que está na tela, sem salvar
  (no máximo 10 por minuto, porque cada exemplo é pago).

A aba **Inteligência artificial** ficou só com a conta: ligar/desligar, modelo e API key. O
estilo que a empresa tinha lá foi copiado para cada celebração e anúncio pela migration
`20261114000000_message_style`, e continua sendo o ponto de partida das celebrações novas.

Marcadores: `{Nome}`, `{PrimeiroNome}`, `{Anos}`, `{Data}`, `{Data de Nascimento}` (sem o ano),
`{Admissão}`, `{Cargo}` e as colunas extras. A idade nunca aparece: celebrações na Data de
Nascimento não contam anos.

## Anúncios (`/anuncios`)

Datas que não dependem de funcionário: **todo ano** (dia/mês, com ano opcional para contar
`{Anos}`) ou **uma vez só** (data completa). Também têm canal, horário, texto-base e IA.
Marcadores: `{Título}`, `{Anos}`, `{Data}`.

**Mensagem da IA fixada:** nos anúncios a IA não escreve sozinha. "✨ Gerar mensagem com IA"
(ou "↻ Gerar outro") cria o texto, que é salvo na hora no anúncio (`notice.ai_text`, via
`PUT /notices/:id/ai-text`, sem depender do botão Salvar) e é publicado
exatamente assim, sem chamar a IA de novo. Dá para editar o texto à mão ou limpar (sem texto
fixado, a IA escreve na hora). Num anúncio anual que conta `{Anos}`, o texto fixado só vale
enquanto traz os anos certos; no ano seguinte, a IA escreve um novo na hora.

## Pessoas marcadas e imagem (celebrações e anúncios)

- **@ Marcar pessoa:** abre a lista de funcionários com conta Microsoft. O texto-base recebe
  `{@Diego Manarelli}`, que no Teams vira a @menção (o Diego é notificado).
  - O painel manda só o `aadObjectId`; o backend confere se a pessoa é funcionário da
    MESMA empresa e pega o nome do cadastro.
  - Para a IA, a marcação vira `{marcado1}` (o nome não sai do servidor, como o `{pessoa}`).
    O pedido ganha a linha "Marcações obrigatórias", e a resposta sem a marcação é recusada
    (sai o texto-base).
  - Até 10 pessoas. Quem sai do texto sai da lista ao salvar.
- **Imagem:** PNG, JPEG ou GIF, até 3 MB, enviada em `POST /uploads/images` e mostrada abaixo
  do texto do card.
  - Fica em `CELEBRE_UPLOADS_DIR/<organização>/<uuid>.<ext>`; o tipo é conferido pelos bytes.
  - O Teams baixa a imagem por `CELEBRE_PUBLIC_URL/uploads/…`, um link **público** e
    impossível de adivinhar. Não use imagens confidenciais.
  - Sem `CELEBRE_PUBLIC_URL`, o post sai sem a imagem (aviso no log).
  - O nginx precisa aceitar o envio: `client_max_body_size 4m;` (o padrão é 1 MB).
  - Faça backup da pasta junto com o banco.

## Agenda (`/agenda`)

Calendário de 5 semanas com tudo o que será (ou já foi) publicado. Clicar num item mostra o
canal, a mensagem como sai no Teams, se a IA escreve na hora e o **prompt enviado à IA** (com o
nome trocado por `{pessoa}`). Dá para copiar a mensagem e o prompt.

Itens escritos pela IA mostram um **exemplo gerado na hora** (chamada paga, até 10 por minuto),
com o texto-base recolhido como reserva.

**Mensagem só deste dia:** "Editar esta mensagem" troca o texto de UM item (ex.: o aniversário
do Victor em 08/12) sem mexer na celebração. Ela sai exatamente como foi salva, sem a IA
reescrever, e não vale para os outros anos nem para as outras pessoas. Os nomes digitados com
`@` (a pessoa celebrada e as marcadas na celebração) continuam virando @menção no Teams.
"Voltar ao automático" apaga a edição. Itens já publicados mostram o texto que saiu de verdade
(guardado em `post.text`). Fica na tabela `occurrence_message`; dias que já
passaram ou já publicados não podem ser editados.

## Horários

O agendador roda a cada 5 minutos por padrão (`CELEBRE_ANNOUNCEMENT_CRON`; na VM, a cada minuto)
e publica o que é de hoje e **está no horário**: do horário da celebração até
`CELEBRE_ANNOUNCEMENT_WINDOW_MINUTES` (padrão 5) minutos depois. O horário de cada
celebração e anúncio é de **5 em 5 minutos** (09:00, 09:05, 09:10…): o formulário só oferece
esses valores e a API recusa os outros.

| Celebração das 09:00 | Publica? |
|---|---|
| rodada das 09:00 a 09:04 | sim (uma vez por canal) |
| criada ou com o horário mudado às 15:00 | **não**: espera a próxima ocorrência |
| servidor fora do ar das 08:50 às 09:30 | não: passou da janela |

Para publicar fora do horário, use o comando **"@Celebre anunciar hoje"** no Teams, que publica
tudo o que é de hoje e ainda não saiu. A janela precisa ser maior ou igual ao intervalo do cron, senão
uma celebração pode cair entre duas rodadas e nunca sair.

## Migração dos dados antigos

A migration `20261113010000_employees_and_templates`:

- transforma aniversários e tempos de casa em funcionários, juntando a mesma pessoa (mesmo Object
  ID, ou mesmo nome) numa linha só;
- transforma datas especiais em anúncios anuais (a frase do admin continua; `{anos}` vira `{Anos}`);
- apaga as tabelas `celebration` e `celebration_announcement`.

O que não é levado: a frase personalizada e a mensagem extra de cada aniversário ou tempo de casa
(agora o texto é da celebração, igual para todos), e o histórico do que já foi publicado. Por isso,
no dia da migração, o que já saiu antes dela pode sair de novo: rode a migration fora do horário das
publicações (ex.: à noite).
