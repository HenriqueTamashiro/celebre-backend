# Como cadastrar uma empresa cliente

Guia para quem opera o Celebre (admin da plataforma). Explica como dar acesso a uma
empresa nova e aos usuários dela. Para entender o porquê de cada passo, veja
[multiempresa.md](multiempresa.md).

Exemplo usado do começo ao fim: empresa **Acme**, primeira admin **Joana**
(`joana@acme.com.br`).

---

## Resumo

```text
1. (uma vez só)   Celebre configurado para aceitar outras empresas
2. Pedir ao TI da Acme       → ID do locatário (tenant) e e-mail da primeira admin
3. Plataforma → Empresas     → + Nova empresa
4. TI da Acme                → consente o app (link)
5. Joana entra com a conta Microsoft da Acme → convite vinculado
6. Joana adiciona o restante do time em "Administradores"
```

---

## 1. Pré-requisitos (só na primeira vez)

Confira antes de cadastrar a primeira empresa de fora:

| Onde | O que precisa estar assim |
|---|---|
| Azure → Registros de aplicativo → **Celebre-APP** → Authentication → *Supported accounts* | **Vários locatários de ID de Entra** |
| Celebre-APP → **Expor uma API** | URI `api://<ID do aplicativo>` e escopo `access_as_user` habilitado |
| Celebre-APP → Authentication → URI de redirecionamento | Plataforma **SPA**: `http://localhost:5173/login` (dev) e a URL de produção `/login` |
| `celebre-frontend/.env` | `VITE_AZURE_AD_TENANT_ID=organizations` (reinicie o Vite depois de mudar) |
| `celebre-backend/.env` | `AZURE_AD_CLIENT_ID` e `AZURE_AD_CLIENT_SECRET` preenchidos |
| Você | Ser **admin da plataforma**: o menu lateral mostra a seção **Plataforma**. O primeiro admin (`BOOTSTRAP_ADMIN_*`) já nasce assim; os outros são promovidos em Plataforma → Usuários |

> Com `VITE_AZURE_AD_TENANT_ID` igual ao ID da Solo, a tela da Microsoft só aceita contas
> da Solo e ninguém de fora consegue entrar, mesmo cadastrado.

---

## 2. O que pedir ao TI da empresa

| Informação | Onde o TI encontra | Exemplo |
|---|---|---|
| **ID do locatário** (tenant) | Portal do Azure → Microsoft Entra ID → Visão geral → "ID do locatário" | `aaaa1111-2222-4333-8444-555566667777` |
| **Nome e e-mail** da primeira admin | — (é o e-mail corporativo com que ela entra no Microsoft 365) | Joana, `joana@acme.com.br` |
| ID do objeto da admin *(opcional)* | Entra ID → Usuários → Joana → "ID do objeto" | `bbbb2222-…` |

Esses IDs **não são segredos**: só identificam a empresa e a pessoa.

**Se o TI não souber o tenant**, descubra pelo domínio. Abra no navegador:

```text
https://login.microsoftonline.com/acme.com.br/v2.0/.well-known/openid-configuration
```

O ID do tenant está no meio do campo `"issuer"`:
`https://login.microsoftonline.com/<tenant>/v2.0`.

---

## 3. Cadastrar a empresa no painel

1. Menu **Plataforma → Empresas → + Nova empresa**.
2. Preencha:

   | Campo | Valor |
   |---|---|
   | Nome da empresa | `Acme` |
   | ID do locatário (tenant) | o GUID do passo 2 |
   | Primeiro administrador → Nome | `Joana Marques` |
   | Primeiro administrador → E-mail corporativo | `joana@acme.com.br` |
   | ID do objeto | **deixe vazio** (ou cole, se o TI passou) |

3. **Criar empresa**. Você vai para o painel da Acme, com a Joana na lista como
   **"Convite pendente"**.

> **Convite pendente**: a Joana ainda não entrou. No primeiro login Microsoft dela, o
> Celebre confere se o token é do tenant da Acme e se o e-mail bate com o convite, e então
> vincula a conta. Por isso o ID do objeto é opcional.

Erros comuns nesta tela:

| Mensagem | Causa |
|---|---|
| "Este tenant já pertence à empresa X" | A empresa já foi cadastrada (ou o GUID foi copiado errado) |
| "Este e-mail já tem acesso pela empresa X" | O e-mail é único no Celebre: a pessoa já está em outra empresa |
| "O ID do locatário (tenant) deve ser um GUID" | Faltou um pedaço ou sobrou espaço/aspas ao copiar |

---

## 4. O TI da empresa consente o app

Envie este link ao **administrador de TI** da Acme. Troque `<tenant>` pelo ID do
locatário e `<client id>` pelo `AZURE_AD_CLIENT_ID`:

```text
https://login.microsoftonline.com/<tenant>/adminconsent?client_id=<client id>
```

Ele entra, vê as permissões ("Entrar e ler o perfil" e "Ler o perfil básico de todos os
usuários") e clica em **Aceitar**. Só pode fazer isso quem é Administrador Global,
Administrador de Aplicativos ou Administrador de Aplicativos de Nuvem na Acme.

O consentimento é o que libera, para a Acme:

- a lista de pessoas e as fotos no formulário de celebração;
- a busca em "Administradores";
- a sincronização de aniversários e tempo de casa com a Microsoft
  ([sincronizacao-microsoft.md](sincronizacao-microsoft.md)).

Sem ele, o login pode até funcionar (depende da política da Acme), mas a lista de pessoas
responde **"Falta consentimento para a permissão User.ReadBasic.All"**.

**Opcional, para o TI da Acme:** em Entra ID → Aplicativos empresariais → Celebre-APP →
Propriedades → **Atribuição obrigatória = Sim**. Com isso, só as pessoas ou grupos que ele
escolher conseguem entrar no Celebre.

---

## 5. Primeiro acesso da admin

1. Joana abre o painel → **Entrar com Microsoft** → conta `joana@acme.com.br`.
2. Ela entra e vê **só** os dados da Acme (vazios no começo).
3. No painel da Acme (Plataforma → Empresas → Acme), o selo "Convite pendente" da Joana
   vira **"Microsoft"**.

Se der errado:

| O que a Joana vê | Causa | O que fazer |
|---|---|---|
| "Sua empresa ainda não usa o Celebre" | O tenant cadastrado não é o da conta dela | Conferir o ID do locatário no painel da Acme |
| "Sua conta Microsoft não tem acesso ao Celebre" | O e-mail do convite é diferente do e-mail de login dela | Corrigir o e-mail em **Editar** no painel da Acme |
| "Use a conta Microsoft da sua empresa" | Entrou com conta pessoal (Outlook/Hotmail) | Usar a conta corporativa |
| Erro com código `AADSTS…` | Configuração do Azure | Ver o pré-requisito 1; o código diz qual item |

---

## 6. Depois do cadastro

**A admin da empresa monta o próprio time.** Em **Administradores**, a Joana busca as
pessoas pelo nome ou e-mail (a lista não é carregada inteira: só o que ela digita é buscado, e só no diretório da Acme), e elas entram com a conta Microsoft.

**O que o admin da plataforma pode fazer** a qualquer momento, em Plataforma →
Empresas → Acme:

| Ação | Efeito |
|---|---|
| **Adicionar usuário** | Nome + e-mail: vira convite, como no passo 3 |
| **Desativar** usuário | Perde o acesso **na hora** (próxima ação dele dá "Seu acesso foi encerrado"). Reversível em "Ativar". |
| **Editar → Desvincular a conta Microsoft** | Volta a ser convite: útil se a pessoa trocou de conta |
| **Excluir** usuário | Remove o acesso de vez |
| Status **Suspensa** | Ninguém da Acme entra e o agendador para de anunciar para ela. Reversível. |
| **Excluir empresa** | Apaga a Acme e **tudo** dela (usuários, datas, canais, IA). Pede o nome exato. Sem volta. |
| **Tornar admin da plataforma** | Só aparece para pessoas da **sua** empresa; cliente nunca recebe esse acesso |

**Plataforma → Usuários** mostra todos os usuários de todas as empresas, com filtro por
empresa.

---

## Limitações atuais

| Ponto | Situação |
|---|---|
| **Parabéns no Teams da empresa nova** | Não testado: o bot é SingleTenant e não se sabe se ele consegue postar sozinho no Teams de outro tenant. Ver [Etapa 4](multiempresa.md#etapa-4--o-bot-em-outras-empresas-pesquisa-de-30112026). A empresa já usa o painel. |
| **Custo da IA** | Se a empresa não cadastrar a própria chave em "Inteligência artificial", usa a variável do provedor escolhido no `.env` do servidor (ex.: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`) e o custo fica com quem opera o Celebre. |
| **Um e-mail, uma empresa** | O mesmo e-mail não pode ter acesso a duas empresas. |
| **Cadastro feito por nós** | De propósito: só o admin da plataforma cria empresas. Sem isso, ninguém da empresa entra, nem com conta Microsoft. |
