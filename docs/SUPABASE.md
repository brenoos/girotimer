# Configurar o Supabase

Passo a passo para ligar a conta e o sync. Nada aqui pede chave secreta nem senha do banco neste computador.

## Ambientes

Dois projetos no Supabase, separados de ponta a ponta (decisão de 09/12/2026, [GT-16](https://linear.app/bx7/issue/GT-16)): nada que se testa toca os dados de quem usa o app.

|                     | Desenvolvimento                                                      | Produção                                    |
| ------------------- | -------------------------------------------------------------------- | ------------------------------------------- |
| Projeto no Supabase | **Giro** (o primeiro, de 30/11/2026)                                 | **Giro Prod**                               |
| Plano e região      | Free, São Paulo                                                      | Free, São Paulo                             |
| Quem fala com ele   | `.env.local`, o canal `preview` (TestFlight e teste interno do Play) | builds e atualizações do canal `production` |
| Web                 | `girotimer.dev`                                                      | `girotimer.app`                             |
| Remetente do código | `code@account.girotimer.dev`                                         | `code@account.girotimer.com`                |
| Chave do Resend     | uma só dele                                                          | uma só dele                                 |
| Widget do Turnstile | aceita `girotimer.dev` e `localhost`                                 | aceita `girotimer.app`                      |
| Backup              | só à mão (para testar o backup com dados)                            | todo dia ("Backup", abaixo)                 |

- Os passos deste documento valem para os dois projetos. Onde há data e "feito", é o de desenvolvimento.
- O `girotimer.dev` está na Cloudflare, com os mesmos nameservers do `girotimer.com`. Todo `.dev` só abre por HTTPS (está na lista de HSTS dos navegadores). Os subdomínios `dev.girotimer.com` e `dev.account.girotimer.com`, pensados antes, não são usados.
- Não há app de desenvolvimento separado nas lojas: o do celular é o de produção, e o desenvolvimento se testa no simulador, no preview ou em `girotimer.dev`.
- Qual build fala com qual projeto se decide nas variáveis de cada ambiente do EAS (docs/RELEASE.md, passo 2 de "Antes"), e a web de cada domínio é gerada com as variáveis do seu projeto.
- O plano Free pausa o projeto depois de 7 dias de pouco uso (risco aceito em 09/12/2026). O Pro fica para quando o uso pedir.

### Criar o projeto de produção

1. Criar o projeto **Giro Prod** na mesma organização e região (South America, São Paulo), plano Free. A senha do banco é gerada no painel e vai direto para o gerenciador de senhas do dono: ela só é usada no endereço do backup.
2. Aplicar os arquivos de `supabase/migrations`, na ordem dos nomes, cada um inteiro numa transação só (passo 2). O segundo liga o `pg_cron` e agenda a limpeza diária.
3. **As versões registradas têm de ser as dos nomes dos arquivos**, iguais nos dois projetos: o backup compara umas com as outras. Pelo conector, a versão registrada é a hora em que a migração foi aplicada; depois de aplicar, acerte cada uma pelo nome e confira:

   ```sql
   update supabase_migrations.schema_migrations set version = '20261130114132' where name = 'sync';
   ```

   ```sql
   select version, name from supabase_migrations.schema_migrations order by version;
   ```

   Tem de voltar uma linha por arquivo, com a versão do nome do arquivo.

4. Conferir as funções com a consulta do passo 2.1 (item 4) e o agendamento:

   ```sql
   select jobname, schedule, command, active from cron.job;
   ```

5. Copiar a configuração de login do projeto de desenvolvimento: SMTP do Resend com a chave **de produção** e o remetente `code@account.girotimer.com` (3.2), os dois modelos de e-mail (3.3), código de 600 segundos e 6 dígitos, `giro://email/*` nas Redirect URLs e o gancho Send Email desligado (3.4), e os limites de "Antes de publicar".
6. Pôr o endereço e a chave publishable dele no ambiente `production` do EAS (docs/RELEASE.md).
7. Entrar com um código numa build de produção, e conferir no painel de cada projeto que a conta apareceu só no certo.

Uma migração nova passa a ser aplicada nos dois: primeiro no de desenvolvimento, e no de produção logo depois do merge, com a mesma versão. Enquanto a produção não a tiver, o backup diário fica vermelho na checagem de estrutura.

### Trocar o remetente do projeto de desenvolvimento

O projeto de desenvolvimento nasceu enviando de `code@account.girotimer.com`, que passa a ser só da produção:

1. No Resend, adicionar o domínio `account.girotimer.dev` (região São Paulo, só envio, sem rastreamento) e criar na Cloudflare, na zona `girotimer.dev`, os registros que ele pedir, sem proxy, como em 3.1. Na raiz do `girotimer.dev`, os mesmos DMARC `p=reject` e SPF `-all` das outras.
2. Criar uma chave do Resend só para ele (**Sending access**, domínio `account.girotimer.dev`) e trocar, no SMTP do projeto de desenvolvimento, a senha e o remetente (`code@account.girotimer.dev`).
3. Trocar a chave do projeto de produção por uma nova, só do `account.girotimer.com`, e apagar a antiga, que os dois chegaram a compartilhar.

## Antes: ligar a proteção contra chaves no git

Uma vez por computador:

```bash
git config core.hooksPath .githooks
```

A partir daí, todo commit é conferido e recusado se levar uma chave, senha ou arquivo `.env`. Para conferir tudo, inclusive o histórico:

```bash
pnpm run check:secrets
```

## 1. Criar o projeto ✅ feito em 30/11/2026

Projeto **Giro**, plano Free, região South America (São Paulo), criado pelo conector do Supabase. A senha do banco não foi definida nem vista por ninguém; o app não usa. Se um dia precisar dela, gere outra no painel.

## 2. Criar as tabelas e funções ✅ feito em 30/11/2026

Aplicadas pelo conector, com as versões que dão nome aos arquivos em `supabase/migrations`:

1. `20261130114132_sync.sql`
2. `20261130114142_cleanup.sql` (limpeza diária às 4h30 UTC, com `pg_cron`)

Conferido no banco real, em transações desfeitas no fim (nada ficou lá): funções idênticas às do repositório, tabelas fora do alcance de quem está ou não logado, contas separadas, `delete_account` e a limpeza. Sem chave, a API responde 401.

Uma mudança futura no banco é sempre uma migração nova, nunca a edição destas.

O conselheiro de segurança do Supabase mostra dois tipos de aviso que são do desenho, para não "corrigir":

- _RLS Enabled No Policy_ em `sync.accounts` e `sync.rows`: ninguém deve ler as tabelas direto.
- _Signed-In Users Can Execute SECURITY DEFINER Function_ nas quatro funções: é por elas que o app fala com o banco, e cada uma age só na conta de quem chama.

### 2.1 Treino ✅ aplicado em 03/12/2026

`supabase/migrations/20261203125043_drills.sql` faz a conta guardar também o treino (tipo `drill`). Aplicado no projeto real em 03/12/2026, pelo conector, como uma migração única, com o ok do dono depois de lido o arquivo inteiro; o SQL registrado é idêntico ao arquivo. Antes, as tabelas foram copiadas para `sync.rows_backup_20261203` e `sync.accounts_backup_20261203`; com o treino já sincronizando, as cópias foram apagadas em 03/12/2026. Num servidor sem ela, o app novo sincroniza sessões e solves como sempre e guarda o treino para enviar depois.

Os passos, para um projeto novo ou uma migração parecida:

1. Fazer uma cópia das tabelas antes, se já houver usuários: no plano Free não há backup automático.
2. Aplicar o arquivo inteiro numa transação só, para nenhum app encontrar as funções faltando no meio e para nada mudar se algo falhar: no editor de SQL do painel, colado entre `begin;` e `commit;`; pelo conector, como uma migração única.
3. Renomear o arquivo com a versão que o projeto registrar, e trocar o nome em `supabase/tests/database.ts`.
4. Conferir, no editor de SQL, que existe só uma função de cada nome e que quem não entrou não pode chamá-las:

   ```sql
   select p.oid::regprocedure as function,
     has_function_privilege('anon', p.oid, 'execute') as anon,
     has_function_privilege('authenticated', p.oid, 'execute') as signed_in
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'sync') order by 1;
   ```

   `anon` tem que ser `false` em todas; `signed_in`, `true` só nas quatro de `public`.

5. Abrir o app e conferir que o treino foi enviado. O app pergunta de novo a um servidor antigo a cada 10 minutos, e ao ser aberto.

O que muda: `sync_pull` e `sync_summary` ganham o parâmetro opcional `kinds`. Os apps já instalados não o mandam e recebem exatamente as respostas de antes, sem nenhuma linha de treino. O desenho está nos comentários do arquivo, e as combinações de app e servidor, antigos e novos, em `supabase/tests/versions.test.ts`.

Num app antigo, "Usar só os deste aparelho" não apaga o treino que estiver na conta: ele não sabe que existe e não perguntou sobre ele.

Para ver o app novo com um servidor sem a migração: `WITHOUT_DRILLS=1 pnpm run account-server`.

Tamanhos, medidos no PGlite com 4.000 linhas de cada:

| Linha                                    | Enviada | Guardada, só os dados | Guardada, com os índices |
| ---------------------------------------- | ------- | --------------------- | ------------------------ |
| Um treino                                | 360 B   | 314 B                 | 0,7 KB                   |
| Solve sem movimentos                     | 420 B   | 364 B                 | 0,8 KB                   |
| Solve com 60 movimentos                  | 2,3 KB  | 1,8 KB                | 2,3 KB                   |
| Solve com 60 movimentos e a análise CFOP | 3,1 KB  | 1,2 KB (comprimida)   | 1,6 KB                   |

Os movimentos (`moves_json`, 1,5 KB; 2,2 KB com a análise) acrescentam de 1,8 a 2,7 KB ao envio e de 0,9 a 1,5 KB ao banco por solve. Cabem cerca de 145 dessas solves por envio. Os 500 MB do plano Free guardam por volta de 700 mil treinos, ou de 200 a 300 mil solves com movimentos. Cada treino conta no limite de 200 mil linhas por conta, junto com as solves, e nos 100 MB da conta (2.2).

### 2.2 Cota e frequência ✅ aplicado em 03/12/2026

`supabase/migrations/20261203213019_quota.sql` fecha o abuso de armazenamento: antes, uma conta podia guardar 200 mil linhas de até 64 KB (uns 12,8 GB), e qualquer e-mail cria conta.

Aplicada no projeto real em 03/12/2026, pelo conector, como uma migração única (versão `20261203213019`), a pedido do dono. Antes, conferido que o `sync_push` em vigor era o do arquivo do treino, e as tabelas copiadas para `sync.accounts_backup_quota` e `sync.rows_backup_quota` (2 contas, 167 linhas). Depois: o código da função idêntico ao arquivo, as mesmas quatro funções abertas só para quem entrou, a contagem de cada conta batendo com as linhas (67 KB no total), e, numa transação desfeita no fim com uma conta de mentira, um envio contado, o limite de frequência respondendo `tooMany`, a conta cheia recusando crescer e ainda aceitando apagar. Nada do teste ficou no banco. **Falta**: abrir o app e ver uma solve sincronizar, e apagar as cópias depois de alguns dias sem problema:

```sql
drop table sync.accounts_backup_quota, sync.rows_backup_quota;
```

O que muda, só em `sync_push` (os parâmetros são os mesmos, então os apps já instalados, de antes ou depois do treino, chamam igual):

- **100 MB por conta**, contados como texto (`octet_length(data::text)`; linha apagada conta zero). A coluna nova `sync.accounts.bytes` soma o que cada envio acrescenta e tira o que as linhas substituídas ou apagadas tinham; a migração preenche as contas que já existem. Um envio que faria a conta crescer além disso responde `accountFull` (413), como já acontecia com as 200 mil linhas. Um envio que não a faz crescer sempre passa: numa conta cheia ainda dá para editar e apagar, e apagar libera espaço. Ao ouvir que a conta está cheia, o app manda primeiro as solves e os treinos apagados no aparelho, fora da vez, e tenta o resto de novo; assim apagar uma sessão destrava o envio mesmo com muitas solves novas na fila na frente. As sessões apagadas mantêm a vez: uma sessão apagada antes de suas solves serem movidas voltaria nos outros aparelhos.
- **Frequência**: até 300 envios seguidos por conta (somando todos os aparelhos), depois 12 por minuto (um a cada 5 s). Passou disso, responde `tooMany` (429), que o app já trata desde a primeira versão; ele tenta de novo na próxima sincronização, a cada 30 s com o app na frente, e o que já foi enviado fica. Enquanto espera, o status da conta diz "Enviando aos poucos: faltam N mudanças" (antes dizia "Foram muitos pedidos"). Guardado em `sync.accounts.busy_until`. Ler (`sync_pull`, `sync_summary`) não tem limite.
- As 200 mil linhas continuam: as apagadas também contam, porque ficam no banco para os outros aparelhos saberem.

Por que esses números (medidos no PGlite como o servidor mede): uma solve sem movimentos ocupa 340 B, com movimentos 1,8 KB, com movimentos e a análise 2,5 KB; um treino, uns 300 B. 100 MB cabem perto de 290 mil solves sem movimentos (antes disso chegam as 200 mil linhas, que dão uns 68 MB), 55 mil com movimentos ou 40 mil com a análise: anos de um cuber pesado com cubo inteligente, ou uma mistura como 100 mil solves comuns e 25 mil com análise. 300 envios de 400 linhas mandam 120 mil linhas de uma vez, uma conta inteira importada do csTimer; 12 por minuto é mais do que uma pessoa resolvendo faz (seria uma solve a cada 5 s, sem parar). O pior caso de uma conta cai de 12,8 GB para uns 100 MB de dados mais o peso das linhas; contra muitas contas, a defesa é a de "Antes de publicar".

Os passos, para um projeto novo ou uma migração parecida:

1. Fazer uma cópia das tabelas antes, no editor de SQL: `create table sync.accounts_backup_<data> as table sync.accounts;` e o mesmo para `sync.rows` (no plano Free não há backup automático).
2. Ler o arquivo inteiro e aplicá-lo numa transação só (entre `begin;` e `commit;` no editor de SQL, ou pelo conector, como uma migração única). A primeira instrução trava `sync.accounts`, então nenhum envio encontra a função pela metade; a contagem das contas existentes leva o tempo de ler todas as linhas uma vez.
3. Renomear o arquivo com a versão que o projeto registrar, e trocar o nome em `supabase/tests/database.ts`.
4. Conferir com a consulta do 2.1 que continuam as mesmas quatro funções abertas só para quem entrou, e que a contagem bate:

   ```sql
   select accounts.account_id, accounts.bytes, coalesce(sum(octet_length(stored.data::text)), 0) as measured
   from sync.accounts left join sync.rows as stored using (account_id)
   group by accounts.account_id, accounts.bytes
   having accounts.bytes <> coalesce(sum(octet_length(stored.data::text)), 0);
   ```

   Não pode voltar nenhuma linha.

5. Abrir o app, fazer uma solve e ver que sincronizou.
6. Apagar as cópias do passo 1 depois de alguns dias sem problema.

Para desfazer, basta reaplicar o `sync_push` de `20261203125043_drills.sql` (as colunas novas podem ficar).

## 3. E-mail com o código

O Supabase envia pelo SMTP do [Resend](https://resend.com), sem código nosso no meio. Com SMTP próprio, os modelos de e-mail são editáveis também no plano grátis ([regra de 03/06/2026](https://supabase.com/changelog/46599-changes-to-email-template-customisation-on-free-tier)). A conta do Resend, a mesma para os dois ambientes, está no plano Pro desde 17/12/2026: sem teto diário, com a cota mensal do plano (no painel do Resend). O grátis aceitava 3.000 e-mails por mês e só 100 por dia, ou seja, 100 entradas em aparelhos novos por dia.

**O remetente é um só por ambiente**, em qualquer idioma (decisão de 30/11/2026): `code@account.girotimer.com` na produção, o único que as pessoas veem, e `code@account.girotimer.dev` no desenvolvimento ("Ambientes"). Com um endereço só, um golpe é mais fácil de reconhecer. Só o conteúdo muda de idioma.

Até 30/11/2026 quem enviava era uma função nossa (`send-email`), pelo gancho de e-mail do Supabase, porque havia um remetente por idioma. Está no histórico do git (`c8bfd89`).

### 3.1 Domínios ✅ feito em 30/11/2026

- `girotimer.com` e `girotimer.com.br` (registrados no HostGator) usam o DNS da Cloudflare, plano grátis.
- No Resend, região São Paulo, só envio, sem rastreamento de abertura nem de cliques: `account.girotimer.com`.
- Na Cloudflare, quatro registros em `girotimer.com`, todos sem proxy: DKIM (`resend._domainkey`), MX e SPF (`send`) e o CNAME do Forge, o envio próprio do Resend (`rsend`).

- Contra falsificação, nas duas raízes: DMARC `p=reject` e SPF `-all`. Nada pode sair direto de `@girotimer.com` nem do `.com.br`; para criar um `contato@`, mude esses registros antes.

Não edite esses registros: sem eles o e-mail para ou cai no spam.

### 3.2 Ligar o SMTP ✅ feito em 30/11/2026

1. No Resend, **API Keys → Create**: permissão **Sending access**, domínio `account.girotimer.com`. A chave é **secreta**: vai direto para o passo 2, nunca para arquivo do projeto nem conversa.
2. No Supabase, **Authentication → Emails → SMTP Settings**, ligue e preencha:

| Campo        | Valor                        |
| ------------ | ---------------------------- |
| Sender email | `code@account.girotimer.com` |
| Sender name  | `Giro`                       |
| Host         | `smtp.resend.com`            |
| Port         | `465`                        |
| Username     | `resend`                     |
| Password     | a chave do passo 1 (secreta) |

### 3.3 Modelos ✅ colados em 30/11/2026

Em **Authentication → Emails → Templates**, nos dois: **Confirm sign up** (conta nova) e **Magic link or OTP** (conta que já existe). Os textos são iguais nos dois:

- assunto: `supabase/templates/subject.txt`;
- corpo: `supabase/templates/code.html`.

O painel guarda uma cópia: quem muda o arquivo cola de novo nos dois. O teste `supabase/tests/templates.test.ts` confere os arquivos, não o painel. O modelo escolhe o idioma só pelo `RedirectTo` (3.4): em Go, comparar algo que não existe é erro, e o e-mail não sairia.

### 3.4 Código e idioma

- Em **Authentication → Sign In / Providers → Email**: validade do código em **600 segundos** e tamanho **6**.
- Em **Authentication → URL Configuration → Redirect URLs** está `giro://email/*` ✅. O app manda o idioma do aparelho nesse endereço, que ninguém abre: ele só chega ao modelo. Sem isso, o e-mail sai em inglês.
- O gancho **Send Email** fica **desligado**: ligado, ele passa na frente do SMTP.

Testado em 30/11/2026 no projeto real, com conta que já existia (nos dois idiomas) e com conta nova (em inglês; em português, o modelo é o mesmo mas o cadastro não foi testado).

### 3.5 Sobras a remover

Do envio antigo: o gancho e os segredos da função no Supabase, a chave antiga do Resend, e o domínio `conta.girotimer.com.br` no Resend. A função e os 4 registros do domínio no DNS já saíram (30/11/2026); no `.com.br` ficam só o DMARC e o SPF, que impedem usá-lo em golpes.

## 4. Dar ao app o endereço e a chave pública

Em **Project Settings → API Keys**, copie a chave **publishable** (`sb_publishable_…`). **Nunca a secret** (`sb_secret_…`) nem a `service_role`.

Crie você mesmo o arquivo `.env.local` na pasta do projeto, com os valores do projeto de **desenvolvimento** (os de produção ficam só no EAS), sem colar a chave em conversa nenhuma:

```
EXPO_PUBLIC_SUPABASE_URL=https://SEU-PROJETO.supabase.co
EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_...
```

Se existir um `.env.development.local` (do servidor de teste), apague-o: ele vale mais que o `.env.local`.

Confira que o git ignora o arquivo e que a chave é do tipo certo:

```bash
git check-ignore .env.local
```

```bash
node scripts/check-secrets.mjs --env
```

O celular precisa de um dev build novo (o `expo-secure-store` tem código nativo), feito em `apps/app`:

```bash
pnpm exec expo run:ios --device
```

## 5. Conferir

Entrar no celular e na web com o mesmo e-mail e ver os mesmos tempos.

Quando tudo estiver funcionando, considere desconectar o conector do Supabase do Claude: ele tem acesso de administrador ao banco, e com usuários reais alcançaria os e-mails deles.

## Sem projeto: servidor de teste

Para desenvolver sem o Supabase, um servidor local roda o mesmo SQL num Postgres em memória e imita o login. Os códigos aparecem no terminal, e tudo some ao parar:

```bash
pnpm run account-server
```

Com um `.env.local` do projeto real na pasta, **não basta** passar as variáveis no comando: no modo de desenvolvimento os arquivos `.env*` vencem, e o teste iria para o projeto real. Com o servidor da 8081 em uso, teste numa build: `EXPO_NO_DOTENV=1 EXPO_PUBLIC_SUPABASE_URL=… EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_local pnpm exec expo export -p web --output-dir <pasta temporária>`, servida na 8082.

Sem nada rodando com o projeto real, em `.env.development.local` (apague depois):

```
EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
EXPO_PUBLIC_SUPABASE_KEY=sb_publishable_local
```

## Backup

O plano Free não tem backup. Um workflow do GitHub (`.github/workflows/backup.yml`, "Database backup") copia o banco com `pg_dump` e guarda no Cloudflare R2 (grátis até 10 GB), sem trocar de backend (decisão de 09/12/2026).

- **Quando**: todo dia às 07:17 UTC (04:17 em Brasília), o de produção, disparado por um Worker da Cloudflare (`scripts/backup/schedule-worker.mjs`), como o **Run workflow** faz à mão. O agendamento do próprio GitHub atrasa horas ou nem roda quando o GitHub está cheio (em 16/12/2026 rodou às 02:57 e às 17:57 em vez de 07:17; decisão de 17/12/2026). Ele ficou como reserva, às 13:17 UTC: só faz a cópia se nenhuma de produção deu certo nas 20 horas anteriores, e então avisa no resumo que o Worker falhou. Uma cópia feita assim é a única do dia, não uma a mais. À mão, em **Actions → Database backup → Run workflow**, escolhendo `prod` ou `dev` em `source`. O endereço do banco nunca é digitado: `source` só escolhe entre os secrets `PROD_DB_URL` e `DEV_DB_URL`.
- **O que guarda**: um arquivo por cópia, `prod/giro-prod-<data>T<hora>Z.tar` (ou `dev/giro-dev-…`), com:
  - `database.dump`: os schemas `auth`, `public`, `sync` e `supabase_migrations`, estrutura e dados (formato próprio do `pg_dump`). Do `auth` vão só as linhas de `users`, `identities` e `schema_migrations`: nenhuma sessão de login entra na cópia, porque quem a tivesse usaria as contas abertas (decisão de 16/12/2026);
  - `cron-jobs.sql`: os agendamentos do `pg_cron`, que o dump não leva;
  - `roles.txt`: os papéis que o dump cita;
  - `manifest.json`: a hora e quantas linhas havia em `auth.users`, `auth.identities`, `sync.accounts` e `sync.rows`, contadas no mesmo instantâneo do dump.
- **O que confere**, a cada cópia, depois de guardá-la no R2 (uma cópia reprovada ainda é a única daquele dia):
  1. restaura tudo num Postgres descartável, dentro do próprio workflow;
  2. **estrutura**: as migrações registradas são as de `supabase/migrations`, estão lá as tabelas, as quatro funções que o app chama, as chaves estrangeiras para `auth.users` e o agendamento do `pg_cron`, e nenhuma outra tabela do `auth` tem linhas. Roda sempre, e reprova o que vier vazio ou pela metade;
  3. **linhas**: as quatro contagens do banco restaurado batem com as da origem. Diferente reprova; zero nos dois lados passa com aviso, porque uma tabela vazia não prova nada;
  4. **prazo**: nenhuma cópia da pasta tem mais de 30 dias (com 2 de folga, porque o R2 não apaga na hora). Quem apaga é a regra do bucket; se ela faltar, a execução fica vermelha. O prazo é o que a política de privacidade promete: mudar um é mudar `RETENTION_DAYS` em `scripts/backup/verdict.mjs`, a regra e os textos.

  O resultado, as contagens e o aviso ficam no resumo da execução.

- **Sem os secrets, falha**: a execução fica vermelha e o resumo lista os nomes que faltam. Um backup pulado se pareceria com um que deu certo.
- O que a lista esperada contém fica em `scripts/backup/verdict.mjs` (`EXPECTED`): uma migração que cria tabela, função chamada pelo app ou agendamento acrescenta ali.

### O que só o dono faz (uma vez)

Nada disto passa por uma sessão do Claude.

1. **R2**: ativar o R2 na conta da Cloudflare e criar um bucket privado (por exemplo `giro-backups`). Em **R2 → Manage API tokens**, criar um token **Object Read & Write** limitado a esse bucket: ele mostra o Access Key ID e o Secret Access Key uma vez só. No bucket, em **Settings → Object lifecycle rules**, apagar os objetos **30 dias** depois de criados, no bucket inteiro (decisão de 16/12/2026).
2. **Endereço do banco**: no painel do projeto, **Connect → Session pooler** (porta 5432, usuário `postgres.<ref do projeto>`). Tem de ser esse: o endereço direto só responde por IPv6, que o GitHub Actions não tem ([Supabase, IPv4 e IPv6](https://supabase.com/docs/guides/troubleshooting/supabase--your-network-ipv4-and-ipv6-compatibility-cHe3BP)). A senha é a do banco; se ninguém a guardou, gere outra em **Database → Settings** (o app não a usa). **Só letras e números na senha**: com um `@`, `/` ou `:` o endereço fica inválido (em 15/12/2026 um `@` fez a mensagem de erro mostrar um pedaço da senha no log, e a senha foi trocada). O script agora esconde os detalhes de uma conexão que falha.
3. **Secrets no GitHub**, cada um colado direto no GitHub (`gh secret set NOME` pergunta o valor), nunca em arquivo nem em conversa:

   | Secret                 | Onde                      | O que é                                 |
   | ---------------------- | ------------------------- | --------------------------------------- |
   | `PROD_DB_URL`          | environment `production`  | endereço do session pooler do Giro Prod |
   | `DEV_DB_URL`           | environment `development` | o mesmo, do projeto de desenvolvimento  |
   | `R2_ACCOUNT_ID`        | repositório               | id da conta da Cloudflare               |
   | `R2_ACCESS_KEY_ID`     | repositório               | do token do R2                          |
   | `R2_SECRET_ACCESS_KEY` | repositório               | do token do R2                          |
   | `R2_BUCKET`            | repositório               | nome do bucket                          |

   ```bash
   gh secret set PROD_DB_URL --env production
   ```

   O environment `production` aceita só a branch `main` (docs/RELEASE.md, passo 3 de "Antes"), então um workflow de outra branch não alcança o banco de produção. Sem "Required reviewers", ou o backup diário espera aprovação.

4. Rodar à mão com `source: dev` e ver as contagens no resumo: é o teste com dados. Depois com `prod`.
5. **Worker que dispara o backup**:
   1. No GitHub, em **Settings → Developer settings → Fine-grained tokens**, criar um token só para o repositório `brenoos/giro`, com **Actions: Read and write** e nada mais, válido por um ano. Anote no calendário quando vence: vencido, o Worker falha e só a reserva do GitHub faz a cópia.
   2. Na Cloudflare, criar o Worker `giro-backup-schedule` com o código de `scripts/backup/schedule-worker.mjs` (um arquivo só, sem build), um **Cron Trigger** `17 7 * * *` e o subdomínio `workers.dev` desligado: ele não responde a ninguém. Um Claude com o conector da Cloudflare faz isso; o token, não.
   3. Em **Settings → Variables and Secrets** do Worker, criar o secret `GITHUB_TOKEN` e colar o token direto ali, nunca em arquivo nem em conversa.
   4. No dia seguinte, conferir em **Actions → Database backup** que há uma execução "Backup of prod" das 07:17 UTC. Mudou o código do arquivo, o Worker é publicado de novo.

### Restaurar

Precisa das ferramentas do Postgres 17 (`psql`, `pg_restore`). Baixe a cópia do R2 e abra:

```bash
tar -xf giro-prod-<data>.tar
```

O endereço de destino vai sempre pela variável `TARGET_DATABASE_URL`, definida no terminal sem ir para o histórico (por exemplo com `read -rs TARGET_DATABASE_URL && export TARGET_DATABASE_URL`), nunca como argumento.

- **Para olhar ou conferir**, num Postgres vazio (local ou descartável), como o workflow faz:

  ```bash
  scripts/backup/restore.sh giro-prod-<data>
  ```

  Recria os quatro schemas com donos e permissões. Recusa um banco que já tenha algo em `public`.

- **Para voltar a ter um projeto**, depois de perder o de produção: criar um projeto novo como em "Criar o projeto de produção" (migrações e login), e então trazer só os dados:

  ```bash
  scripts/backup/restore.sh --data-only giro-prod-<data>
  ```

  Traz as linhas de `auth.users`, `auth.identities`, `sync.accounts` e `sync.rows` numa transação só (ou tudo, ou nada). As sessões não voltam: cada pessoa entra de novo com um código, e os tempos estão lá. O agendamento já veio com as migrações; `cron-jobs.sql` serve para conferir. Depois, trocar o endereço e a chave no ambiente `production` do EAS e publicar.

  Este caminho foi testado num Postgres com as migrações do repositório, não num projeto do Supabase de verdade: vale ensaiá-lo uma vez num projeto de teste.

## Antes de publicar

A cota (2.2) limita o que uma conta guarda; o que limita quantas contas um bot cria, e quantos e-mails ele faz sair, só se configura no painel: os limites de envio e de verificação, depois o CAPTCHA, que espera o app.

### CAPTCHA no pedido de código

Em **Authentication → Attack Protection** (nas configurações, "Bot and Abuse Protection"), **Enable CAPTCHA protection**, com o provedor (Cloudflare Turnstile, que já usamos no DNS, ou hCaptcha) e a chave **secreta** dele, colada direto no painel.

**Não ligue antes de o app estar pronto.** Ligado, o Supabase recusa todo pedido de código sem um token do CAPTCHA, e nenhum app instalado manda um: ninguém mais entraria. O que o app precisaria:

- a chave **pública** do site (site key) numa variável `EXPO_PUBLIC_…` em `.env.local`, nunca no git;
- o desafio na tela de entrar: na web, o widget do provedor; no celular, uma tela web (WebView) com o mesmo widget, porque os provedores não têm componente nativo;
- o token em `signInWithOtp({ email, options: { captchaToken } })`, em `sendCode` (`src/sync/server.ts`); conferir na hora se `verifyOtp` também pede (a documentação só mostra no cadastro e no pedido);
- no Turnstile, um widget por ambiente ("Ambientes"): o de produção aceita `girotimer.app`, o de desenvolvimento `girotimer.dev` e `localhost`; cada projeto do Supabase recebe a chave secreta do seu;
- uma versão do app com isso publicada e adotada antes de ligar no painel.

### Validade do código

Em **Authentication → Sign In / Providers → Email**, **Email OTP Expiration = 600** segundos: o e-mail diz que o código vale 10 minutos (o padrão do Supabase é 1 hora). Isso muda também a validade dos links de e-mail, que o app não usa. Tamanho do código: 6.

### Limites de envio e de verificação

Em **Authentication → Rate Limits** (passar de um limite responde 429, que o app mostra como "muitos pedidos"):

- **E-mails enviados por hora** (o projeto todo): **200** na produção (decisão de 17/12/2026, com o Resend Pro), uns 4.800 por dia, dentro da cota do plano; 30 no desenvolvimento. Este limite é do projeto inteiro: contra um bot ele não protege ninguém, só faz todo mundo ficar sem código quando estoura. Quem segura um bot são os dois limites por IP abaixo e, depois, o CAPTCHA. Se o uso crescer, suba este número junto com a cota do Resend.
- **Pedidos de código por pessoa**: um a cada 60 s (padrão); mantenha.
- **Entradas e cadastros por IP** e **verificações de código por IP**: **10 a cada 5 minutos** (o padrão é 30). Dificulta adivinhar códigos e criar contas em série, sem atrapalhar quem erra o código uma ou duas vezes. Uma rede com muita gente atrás do mesmo IP (um campeonato, uma escola) divide esses 10: se aparecerem reclamações de "muitos pedidos" num lugar assim, é aqui que se sobe.

### Endereço do idioma

Em **Authentication → URL Configuration → Redirect URLs**, conferir que `giro://email/*` continua na lista (3.4). Sem ele o Supabase troca o endereço pelo padrão e o modelo do e-mail cai no inglês.

Na mesma página, o **Site URL** é o endereço da web do ambiente: `https://girotimer.app` na produção e `https://girotimer.dev` no desenvolvimento. Os e-mails não o usam, mas é para onde o Supabase manda quando um endereço não está na lista; o padrão do projeto novo, `http://localhost:3000`, não serve para ninguém.

### O resto

- Bloquear e-mails descartáveis (gancho "Before User Created").
- Código-fonte (GPL): o site serve `/giro-source.zip` (`pnpm run source`); nos apps, o Sobre só o mostra depois de preencher `site` em `src/core/legal/legal.ts`. A política de privacidade (LGPD) já está no app e em `/privacy-policy.html` (docs/PLAN.md, "Sobre, licenças e privacidade"); revisar o texto e preencher o contato.
- Plano **Pro** só quando o uso pedir (decisão de 09/12/2026): até lá o backup é o de "Backup", e o risco de o Free pausar depois de 7 dias de pouco uso foi aceito. No Pro, o teto de gasto vem ligado; mantenha.
