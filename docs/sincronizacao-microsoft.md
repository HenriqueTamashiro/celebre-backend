# Sincronização com a Microsoft

O Celebre pode carregar sozinho a tabela de **Funcionários** com as pessoas do Microsoft
Entra ID. As celebrações (Aniversário, Anos de empresa…) passam a valer para elas sem ninguém
cadastrar nada (ver [funcionarios-e-celebracoes.md](funcionarios-e-celebracoes.md)).

| Coluna no Celebre | Campo na Microsoft (Graph) | Onde se preenche |
|---|---|---|
| Nome, E-mail | `displayName`, `mail` | Sempre preenchidos |
| Cargo | `jobTitle` | Entra ID → Usuários → pessoa → Propriedades → Informações do trabalho → **Cargo** |
| Admissão | `employeeHireDate` | Mesma tela → **Data de contratação do funcionário** (ou pelo sistema de RH integrado) |
| Data de Nascimento | `birthday` | Perfil da pessoa no Microsoft 365 (preenchido pela própria pessoa, quando a empresa permite) |

Sem Admissão e Data de Nascimento, as pessoas entram na tabela, mas as celebrações não têm
data para elas: dá para completar na própria tabela ou por planilha.

---

## Duas formas de usar

Elas podem ser usadas juntas.

| | **Agora** (botão no painel) | **Automática** (todo dia) |
|---|---|---|
| Onde | Painel → Funcionários → **Sincronizar com a Microsoft** → *Buscar na Microsoft* | Mesmo painel → *Sincronizar sozinho todo dia* |
| Quando | Quando o admin clica | Todo dia, às 8h30 (`CELEBRE_DIRECTORY_SYNC_CRON`), antes das celebrações das 9h |
| Como consulta a Microsoft | Com o login Microsoft do admin (on-behalf-of) | Com o token do próprio app (client credentials), sem ninguém logado |
| Permissão no Graph | `User.Read.All` **delegada** | `User.Read.All` **de aplicativo** |
| Prévia antes de gravar | Sim | Não |

### Regras

As regras valem para as duas formas:

- **Cria quem falta e só completa o que está vazio.** Nunca sobrescreve um valor preenchido
  no Celebre (se o admin corrigiu a Admissão, vale a dele) e nunca apaga ninguém.
- **Quem já está na tabela:**
  - primeiro, o Celebre procura pelo Object ID da pessoa;
  - sem Object ID, procura pelo e-mail ou pelo nome (ignorando acentos, maiúsculas e espaços),
    e vincula a pessoa à Microsoft (ganha a @menção).
- **Funcionário apagado pelo admin não volta.** Ao apagar alguém que veio da Microsoft, o
  Celebre anota o Object ID na tabela `directory_sync_exclusion`. Para não anunciar só o
  aniversário de alguém, apague a Data de Nascimento dela em vez de apagar a pessoa.
- **Ficam de fora:** contas desativadas, convidados (`#EXT#`) e contas sem e-mail.
- **Quem sai da empresa** continua na tabela até o admin remover.
- **Mudança de cargo** na Microsoft não atualiza um Cargo já preenchido no Celebre.

---

## Configuração (uma vez, no Azure)

No registro **Celebre-APP** (o mesmo do `AZURE_AD_CLIENT_ID`) → **Permissões de APIs** →
Microsoft Graph, adicione:

1. **Delegada → `User.Read.All`**: para o botão *Buscar na Microsoft*.
2. **Aplicativo → `User.Read.All`**: só para a sincronização automática.

O backend precisa de `AZURE_AD_CLIENT_ID` e `AZURE_AD_CLIENT_SECRET`. Sem eles, a
automática fica desligada e o painel avisa.

## Consentimento (em cada empresa cliente)

As permissões novas só valem depois que o **admin de TI de cada empresa** aceita de novo o
link de consentimento ([cadastro-de-empresa.md](cadastro-de-empresa.md), seção 4):

```text
https://login.microsoftonline.com/<tenant>/adminconsent?client_id=<client id>
```

Agora a tela também lista "Ler os perfis completos de todos os usuários". Se a empresa
aceitar só a permissão delegada, o botão funciona, mas a automática falha. O painel mostra
"Última rodada falhou: … falta a permissão User.Read.All".

## Erros comuns

| Mensagem | Causa |
|---|---|
| Falta consentimento para a permissão User.Read.All | A empresa ainda não aceitou o link de consentimento atualizado |
| A Microsoft recusou a leitura das datas: falta a permissão User.Read.All | Na automática: falta a permissão **de aplicativo** (ou o consentimento dela) |
| As pessoas entram, mas sem Admissão e Data de Nascimento | Os campos não estão preenchidos no Entra ID: complete na tabela ou por planilha |
