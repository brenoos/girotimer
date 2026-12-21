# Publicar o Giro

Como uma mudança sai da `main` e chega aos aparelhos. Nada aqui pede chave, senha ou token neste repositório: o que é segredo fica na Expo, no GitHub ou nas lojas, colocado pelo dono.

Os comandos do EAS rodam a partir da pasta `apps/app` com `pnpm dlx eas-cli@latest` (o projeto usa pnpm em monorepo). Conferidos no EAS CLI 27.11 e na documentação do SDK 58 em 04/12/2026.

## Como funciona

Há dois jeitos de uma mudança chegar a um app instalado:

- **Pelo ar (EAS Update)**: só o JavaScript e as imagens. O app baixa sozinho, sem passar pela loja.
- **Build nova na loja**: quando muda o que vai dentro do app nativo (um módulo nativo, a versão do Expo ou do React Native, o `apps/app/app.json`, um plugin, `apps/app/modules/`).

Quem decide é a **fingerprint nativa**: um hash de tudo o que é nativo, calculado pelo `@expo/fingerprint`. A versão de runtime do app é essa fingerprint, então uma atualização pelo ar só chega a builds com o mesmo nativo. Em todo PR, o resumo do job `check` da CI diz qual dos dois é ("Arrives over the air (EAS Update)" ou "Needs a new store build", por plataforma), comparando com a `main`. É informativo: nunca falha a CI. A comparação é com a `main`, não com a última build na loja; se um PR anterior pediu build nova e ela ainda não saiu, os seguintes esperam por ela também.

Dois canais, e um perfil de build para cada (em `eas.json`). Cada um fala com o seu Supabase (docs/SUPABASE.md, "Ambientes"):

| Canal        | Perfil       | Onde fica                          | Quem recebe             | Supabase               |
| ------------ | ------------ | ---------------------------------- | ----------------------- | ---------------------- |
| `preview`    | `preview`    | TestFlight e teste interno do Play | só os aparelhos do dono | desenvolvimento        |
| `production` | `production` | App Store e Google Play            | todos                   | produção ("Giro Prod") |

Um pacote feito para o `preview` leva dentro o endereço do Supabase de desenvolvimento. Por isso **nunca se promove um pacote do preview para a produção** (`eas update:republish` de um canal para o outro): a atualização de produção é sempre gerada de novo, com o ambiente `production` (passo 2).

O perfil `development` é uma build de distribuição interna com o ambiente `development` do EAS, sem o Metro: o projeto não tem o `expo-dev-client`, então o dev build (o app com o Metro, para desenvolver) continua saindo de `pnpm run ios` / `pnpm run android`.

O número de build (`buildNumber` no iOS, `versionCode` no Android) fica nos servidores da Expo (`cli.appVersionSource: "remote"`) e sobe sozinho a cada build de `preview` e `production` (`autoIncrement`). A versão que aparece na loja (`version`, como 1.0.0) fica no `app.json` e nunca muda à mão: quem a sobe é o PR do release-please (passo 3). No Sobre, a versão é a do código que está rodando (a do `app.json`, que vai dentro do bundle), então uma atualização pelo ar a muda (escolhido em 19/12/2026); o número de build é o do binário, e nenhuma atualização o muda: "Versão 1.2.0 (5)" pode ser o código da 1.2.0 rodando na build 5, que saiu como 1.0.2. A linha "Atualizado em" diz quando a atualização foi publicada. Saber se a loja tem uma versão mais nova continua sendo pela versão do binário (`src/ui/storeUpdate.ts`). A web mostra a versão com que o site foi feito.

O app já leva o `expo-updates`, que o liga aos canais e define a versão de runtime pela fingerprint, e o `app.json` já aponta para o projeto na Expo (`extra.eas.projectId` e `updates.url`). Uma atualização só chega a uma build feita depois disso.

## Antes: o que só o dono faz (uma vez)

Nenhum destes passos passa por uma sessão do Claude: são contas, senhas e chaves.

### 1. Conta na Expo e o projeto

A conta e o projeto já existem (15/12/2026): o projeto se chama `giro-timer`, e o `apps/app/app.json` guarda o slug, a conta dona (`owner`), o id (`extra.eas.projectId`) e o endereço das atualizações (`updates.url`, que é `https://u.expo.dev/<id>`). Nada disso é segredo.

Num computador novo, basta entrar:

```bash
pnpm dlx eas-cli@latest login
```

Os comandos do EAS rodam sempre dentro de `apps/app`, com as dependências instaladas (`pnpm install` na raiz). Na raiz do repositório o CLI não acha o app: toma o nome do `package.json` da raiz por slug e cria um `app.json` solto lá.

Se um dia o projeto for recriado na Expo, `pnpm dlx eas-cli@latest init` (em `apps/app`) grava o id novo no `app.json`; o `updates.url` se troca à mão, com o mesmo id, e a mudança vai para a `main` por um PR.

### 2. Variáveis do Supabase na Expo

O app de loja recebe o endereço e a chave pública do Supabase das variáveis de ambiente do EAS, nunca do repositório. Cada ambiente do EAS tem os valores do seu projeto:

| Ambiente do EAS          | Projeto no Supabase                 |
| ------------------------ | ----------------------------------- |
| `development`, `preview` | desenvolvimento (o do `.env.local`) |
| `production`             | produção ("Giro Prod")              |

Primeiro os do projeto de desenvolvimento (os mesmos valores do `.env.local`, docs/SUPABASE.md, passo 4):

```bash
pnpm dlx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_URL --environment development --environment preview --visibility plaintext
```

```bash
pnpm dlx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_KEY --environment development --environment preview --visibility sensitive
```

Depois os do projeto de produção, copiados do painel dele:

```bash
pnpm dlx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_URL --environment production --visibility plaintext
```

```bash
pnpm dlx eas-cli@latest env:set --name EXPO_PUBLIC_SUPABASE_KEY --environment production --visibility sensitive
```

Sem `--value`, o CLI pergunta o valor, que assim não fica no histórico do terminal. A chave é a **publishable** (`sb_publishable_…`), nunca a secret. O endereço e a chave de um ambiente são sempre do mesmo projeto: com o endereço de um e a chave do outro, ninguém entra.

- **Nunca `--visibility secret`**: uma variável secreta só é lida nos servidores da Expo, e o `eas update` roda no GitHub (ou no computador). A atualização sairia sem conta. "Sensitive" esconde o valor nos logs; é o que basta para uma chave que vai dentro do app, onde qualquer um a lê de qualquer jeito.
- **Valores diferentes em `preview` e `production`**: o workflow da atualização de produção (passo 2) confere isso antes de publicar e para se a produção estiver sem as variáveis, ou com o endereço ou a chave do preview. Ele não tem como saber se a chave é do mesmo projeto que o endereço: isso se vê entrando com um código numa build de produção.
- O dev build local lê o `.env.local`; o ambiente `development` do EAS serve às builds do perfil `development` feitas na nuvem.

Para conferir (mostra os nomes, e os valores que não são sensíveis):

```bash
pnpm dlx eas-cli@latest env:list preview
```

### 3. O token da Expo no GitHub

Sem ele, o workflow `EAS Update` é pulado a cada merge, sem falhar.

1. Em expo.dev → **Account settings → Access tokens**, criar um token (nome: `github-actions`). O mais seguro é o de um **robot user** da organização, com acesso só a este projeto. Copie-o direto para o passo seguinte, sem colar em conversa nenhuma.
2. No GitHub, no repositório → **Settings → Secrets and variables → Actions → New repository secret**, nome `EXPO_TOKEN`. Ou pelo terminal, que pergunta o valor:

   ```bash
   gh secret set EXPO_TOKEN
   ```

   É um token só, do repositório: os dois workflows o usam (preview e produção).

3. Em **Settings → Environments**, criar o environment `production` e, em **Deployment branches and tags**, deixar só a `main`. É nele que roda a atualização de produção (passo 2) e o backup do banco de produção (docs/SUPABASE.md, "Backup"). **Sem "Required reviewers"**: o backup diário ficaria parado à espera de aprovação.

### 4. Apple

A equipe de assinatura já está no `app.json` (`ios.appleTeamId`), e a conta precisa do Apple Developer Program pago.

**A conta da Apple é individual (pessoa física, no nome do dono)**, ao contrário da do Google Play, que é da BX7 Tecnologia Ltda. Nenhuma das duas lojas exige que os titulares sejam os mesmos, mas a diferença tem efeitos:

- Numa conta individual, a App Store mostra o nome civil do dono como vendedor (_Seller_), e ele não se muda. Já a política de privacidade, o Sobre e o aviso da GPL dão a BX7 como titular e controladora dos dados (`LEGAL.owner` em `src/core/legal/legal.ts`). No iPhone, o vendedor e o texto do app não batem; no Play, sim.
- **Trader status (lei de serviços digitais da UE):** o app rende comissão (o cartão da Oncube), então a resposta é a mesma do Play, comerciante. Nesse caso, a Apple mostra na página do app, na UE, o endereço, o telefone e o e-mail do titular da conta, que numa conta individual são os do dono. Para não expor dados pessoais, use um telefone e um e-mail da empresa (`contato@girotimer.com`) onde a Apple deixar escolher.
- **Para a conta passar à BX7**, o caminho é pedir ao suporte do Apple Developer Program a conversão da conta individual em conta de organização, com o D-U-N-S da BX7 (o mesmo do Play). Pelo que se sabe, a conversão mantém o Team ID e os apps, com as avaliações; confirme com a Apple antes de pedir. Transferir o app para outra conta é pior: o Team ID muda (`ios.appleTeamId`), e com ele o certificado, o perfil e o que o Keychain guarda.

- O `app.json` declara `ITSAppUsesNonExemptEncryption: false`. O app usa HTTPS, o cofre do sistema e, além disso, uma implementação própria de AES-128 (`src/core/bluetooth/aes.ts`) que serve só para falar o protocolo dos cubos e timers Bluetooth da GAN e da QiYi, com as chaves fixas e conhecidas desse protocolo: não protege dado nenhum das pessoas, a função do app não é segurança, e o código-fonte é público. Isso cabe nas isenções da exportação dos EUA (criptografia que não é a função principal do produto, e código aberto publicado); se a Apple perguntar, é essa a resposta. Escolhido em 17/12/2026; se um dia for preferível responder ao formulário de export compliance da Apple, a chave vira `true`, o que muda a fingerprint do iOS.
- Sem a linha `ITSAppUsesNonExemptEncryption`, o CLI pergunta e, ao responder, regrava o `app.json` inteiro com a configuração resolvida (entradas duplicadas, permissões dos plugins). Se o CLI mexer no `app.json` por qualquer pergunta, descarte a mudança (`git checkout -- apps/app/app.json`) e leve só a linha nova por um PR, antes da build.
- Na primeira `eas build` para iOS, o CLI pede o **Apple ID** e cria o certificado e o perfil de distribuição, guardados pela Expo.
- O app já existe no App Store Connect (bundle `app.giro.timer`), e o id dele está em `submit.<perfil>.ios.ascAppId` no `eas.json`: não é segredo, e sem ele o envio não roda sem perguntas (`--non-interactive`). Quando o CLI cria o app e o nome já está tomado na loja, ele põe letras aleatórias no fim: o nome se acerta à mão em App Store Connect → o app → **App Information → Name**.
- Para enviar sem perguntar nada (de um workflow, um dia), criar a chave da API do App Store Connect pelo próprio CLI: `pnpm dlx eas-cli@latest credentials -p ios` → **App Store Connect: Manage your API Key**. Só quem é Account Holder ou Admin na Apple cria a chave.

### 5. Google Play

**Recomendado: conta de organização, em nome da BX7 Tecnologia Ltda.** Uma conta pessoal criada depois de 13/11/2023 só publica para todos depois de um teste fechado com **pelo menos 12 testadores inscritos por 14 dias seguidos**, e de um pedido de acesso à produção que o Google revisa (em geral em até 7 dias). Essa regra é das contas pessoais ([App testing requirements for new personal developer accounts](https://support.google.com/googleplay/android-developer/answer/14151465), conferido em 04/12/2026); a página não fala de contas de organização.

A conta de organização pede ([Required information to create a Play Console developer account](https://support.google.com/googleplay/android-developer/answer/13628312)):

- **D-U-N-S** da BX7 Tecnologia Ltda., pedido de graça à Dun & Bradstreet (leva até 30 dias). Desconfie de quem cobra por ele.
- O nome legal e o endereço no perfil de pagamentos do Google **exatamente iguais** aos do cadastro na D&B; se diferirem, a conta perde a verificação.
- Site da organização, telefone, e um e-mail de contato que não seja genérico nem pessoal.
- A taxa única de US$ 25.
- O Google mostra no Play o nome legal, o D-U-N-S, o endereço, o e-mail e o telefone de desenvolvedor.

Com a conta pronta:

1. No Play Console, **Create app** (pacote `app.giro.timer`). O app fica em rascunho até a ficha da loja e as declarações estarem preenchidas.
2. Criar a **conta de serviço** que o EAS usa para enviar, seguindo o [guia da Expo](https://expo.fyi/creating-google-service-account): um projeto no Google Cloud, a conta de serviço, uma chave JSON e a **Google Play Android Developer API** ligada. No Play Console, em **Users and permissions → Invite new users**, convidar o e-mail da conta de serviço só com as permissões que o guia lista (ver o app, editar rascunhos, publicar em teste e produção, gerenciar faixas de teste e a ficha da loja). Nada de "Admin" nem dados financeiros.
3. Dar a chave à Expo, que a guarda na conta dela:

   ```bash
   pnpm dlx eas-cli@latest credentials -p android
   ```

   Escolher o perfil `production` → **Google Service Account → Manage your Google Service Account Key for Play Store Submissions → Set up…**, e indicar o arquivo JSON. Ele deve estar **fora da pasta do repositório**; depois de enviado, apague-o do computador. Nunca use `serviceAccountKeyPath` no `eas.json`.

A chave que assina o app para o Play (a de upload) é criada pela Expo na primeira `eas build` para Android e fica guardada lá; o Play App Signing guarda a outra.

## 1. Teste: merge, e o preview sai sozinho

1. Fazer o merge do PR na `main`.
2. O workflow **EAS Update** (`.github/workflows/eas-update.yml`) roda sozinho e publica no canal `preview`:

   ```bash
   eas update --channel preview --environment preview --message "<título do commit>" --non-interactive
   ```

3. Os aparelhos do dono, com a build do perfil `preview` (TestFlight ou teste interno do Play), baixam a atualização com o app aberto, e ela entra na abertura seguinte ou ao sair do app e voltar. Para conferir qual código está rodando: Ajustes → Sobre mostra, abaixo da versão, "Atualizado em" com a data em que a atualização foi publicada; sem essa linha, o app roda o código que veio na build.

Se o resumo da CI do PR disse **"Needs a new store build"**, a atualização não chega a essas builds: é preciso uma build de preview nova, que vai sozinha para o TestFlight e para o teste interno do Play (perfil de envio `preview`, faixa `internal`, como rascunho: `releaseStatus: "draft"`, porque o Play recusa outra coisa enquanto o app está em rascunho; o primeiro AAB de um app novo também vai à mão, no Play Console):

```bash
pnpm dlx eas-cli@latest build --profile preview --platform all --auto-submit
```

No iOS, a build aparece no TestFlight depois de processada (10 a 15 minutos).

## 2. Todos pelo ar: o workflow de produção

Depois de testar no preview, a atualização para todos sai da `main` por um workflow que só roda à mão: **Actions → EAS Update (production) → Run workflow**, na branch `main`, com a mensagem (o que muda; a workflow põe a versão na frente, lida do `apps/app/package.json`). Ou pelo terminal:

```bash
gh workflow run eas-update-production.yml --ref main -f message="<o que muda>"
```

Ele (`.github/workflows/eas-update-production.yml`):

1. recusa rodar fora da `main`, ou sem o `EXPO_TOKEN`;
2. confere que o ambiente `production` do EAS tem o seu próprio Supabase, diferente do `preview` (`scripts/check-environments.mjs`);
3. gera o pacote de novo, a partir do commit da `main` em que rodou, e publica:

   ```bash
   eas update --channel production --environment production --message "<mensagem>" --non-interactive
   ```

Nenhum merge dispara esse workflow: o merge na `main` continua indo só para o `preview`. Como o pacote é gerado na hora, o que vai para todos é a `main` daquele momento: rode-o logo depois de testar no preview, antes de outro merge.

Só recebem as builds de produção com o mesmo nativo (a mesma fingerprint).

**Nunca `eas update:republish --channel preview --destination-channel production`**: o pacote do preview fala com o Supabase de desenvolvimento, e todos passariam a entrar e sincronizar lá.

Se algo der errado, voltar para a anterior:

```bash
pnpm dlx eas-cli@latest update:rollback
```

## 3. Versão de loja

A versão sobe pelo semver, sozinha, a partir dos títulos dos PRs (Conventional Commits): `fix:` e `perf:` sobem o patch (1.0.0 → 1.0.1), `feat:` o minor (1.0.0 → 1.1.0), e um `!` depois do tipo (`feat!:`) o major (→ 2.0.0); `docs:`, `chore:`, `refactor:`, `test:`, `build:` e `ci:` não sobem nada. A workflow **Pull request title** recusa um título fora do formato.

A cada merge na `main`, a workflow **Release** (`.github/workflows/release-please.yml`, configurada em `release-please-config.json`) abre ou atualiza um PR **"chore: release x.y.z"** com a versão nova no `package.json`, no `apps/app/package.json` e no `apps/app/app.json`, e com o `CHANGELOG.md`. Ele fica aberto, juntando os PRs seguintes, até a hora de uma versão de loja. A mesma workflow dispara a CI nele: um PR aberto pelo token do GitHub não dispara workflow nenhuma, e sem a CI o ruleset não deixa fazer o merge.

Uma vez, no GitHub: **Settings → Actions → General → Workflow permissions**, marcar **Allow GitHub Actions to create and approve pull requests**. Sem isso, a workflow Release falha ao abrir o PR.

1. Fazer o merge do PR "chore: release x.y.z". A workflow Release cria a tag `v<versão>` e a release no GitHub; o resumo dela diz o commit.
2. Testar no preview primeiro, com uma build nova desse commit (passo 1):

   ```bash
   pnpm dlx eas-cli@latest build --profile preview --platform all --auto-submit
   ```

3. A build de produção, do mesmo commit, num checkout limpo da `main`:

   ```bash
   pnpm dlx eas-cli@latest build --profile production --platform all
   ```

4. Enviar às lojas a última build de cada plataforma:

   ```bash
   pnpm dlx eas-cli@latest submit --profile production --platform all --latest
   ```

   Ou junte os dois passos com `--auto-submit` no `eas build`.

5. Publicar o código-fonte dessa versão no repositório público (a condição da permissão do csTimer para as lojas), a partir do mesmo commit da build:

   ```bash
   pnpm run publish:source
   ```

   Ele prepara um commit com os arquivos do zip e a tag `v<versão>` e diz onde está; conferido, rode de novo com `-- --push`. O envio vai pelo mesmo caminho do `origin` deste repositório (SSH ou HTTPS), onde o git já tem acesso ao GitHub; se falhar, o commit e a tag continuam na pasta que ele diz.

6. **iOS**: o envio vai para o TestFlight; mandar para a revisão da App Store é no App Store Connect, à mão. **Android**: vai para a faixa de produção e para a revisão do Google. Na primeira vez, o app ainda precisa da ficha da loja e das declarações (privacidade, classificação etária, público-alvo) preenchidas no Play Console. Também na primeira vez, no App Store Connect, em **App Information → License Agreement**, trocar o contrato padrão da Apple pelo texto da GPL: a permissão do csTimer pede que nada restrinja os direitos da GPL.

Na primeira publicação em cada loja, preencher a URL dela em `apps/app/src/ui/stores.ts`, e só fazer o merge quando a página da loja abrir.

A primeira versão pública, a 1.0.0, foi marcada à mão com `release-as` no `release-please-config.json` e saiu em 17/12/2026; a linha foi tirada logo depois, porque enquanto ela fica lá o release-please propõe a mesma versão de novo. Para forçar uma versão um dia, é o mesmo caminho: `release-as` num PR, o merge do PR de versão, e outro PR que a tira (o `scripts/version.test.mjs` falha se ela ficar igual ou abaixo da versão atual).

## Web (Cloudflare Pages)

A web sai pelo workflow `Web deploy` (`.github/workflows/web-deploy.yml`), que envia o export (`apps/app/dist`) ao Cloudflare Pages por upload direto, com o Wrangler numa versão fixa. Dois destinos, cada um com o seu Supabase (docs/SUPABASE.md, "Ambientes"):

| Destino       | Quando                           | Branch no Pages | Domínio         | Supabase               |
| ------------- | -------------------------------- | --------------- | --------------- | ---------------------- |
| `development` | a cada merge na `main`, ou à mão | `dev`           | `girotimer.dev` | desenvolvimento        |
| `production`  | só à mão                         | `main`          | `girotimer.app` | produção ("Giro Prod") |

Cada destino roda no environment do GitHub de mesmo nome e monta o app com as variáveis dele (`EXPO_NO_DOTENV=1`: nenhum `.env` entra). Como no EAS, **nunca se promove um deploy de desenvolvimento para a produção** (nem pelo painel do Pages): o de produção é sempre montado de novo, com as variáveis de produção. Antes de enviar, o workflow confere que o app não leva nada secreto (`check-secrets.mjs --dist`) e que fala com o projeto Supabase do environment e com nenhum outro (`scripts/check-web-supabase.mjs`). Só roda a partir da `main`.

### O que só o dono faz (uma vez)

Nenhum destes passos passa por uma sessão do Claude: são contas e tokens.

1. **O projeto no Pages** (feito em 17/12/2026): `giro`, na conta da Cloudflare em que estão os domínios, com a branch de produção `main` (a que o workflow usa para `girotimer.app`). O endereço dele é `giro-enf.pages.dev`; não é segredo. Para recriar:

   ```bash
   pnpm dlx wrangler@4.175.0 login
   pnpm dlx wrangler@4.175.0 pages project create giro --production-branch main
   ```

2. **O token da API.** No painel da Cloudflare, **My Profile → API Tokens → Create Token → Custom token**, com uma permissão só: **Account → Cloudflare Pages → Edit**, e só esta conta em **Account Resources**. Copie-o direto para o passo 3, sem colar em conversa nenhuma. O id da conta aparece no painel (**Workers & Pages**, ou na visão geral de uma zona, à direita).

3. **Os environments do GitHub.** Em **Settings → Environments**, o `production` já existe (passo 3 do EAS acima); criar também o `development`, e nos dois deixar em **Deployment branches and tags** só a `main`. Em cada um:

   - **Secrets**: `CLOUDFLARE_API_TOKEN` e `CLOUDFLARE_ACCOUNT_ID` (os mesmos nos dois). Pelo terminal, que pergunta o valor:

     ```bash
     gh secret set CLOUDFLARE_API_TOKEN --env production
     gh secret set CLOUDFLARE_ACCOUNT_ID --env production
     ```

     e de novo com `--env development`.

   - **Variables**: `CLOUDFLARE_PAGES_PROJECT` (o nome do passo 1), `EXPO_PUBLIC_SUPABASE_URL` e `EXPO_PUBLIC_SUPABASE_KEY`. No `development`, os do projeto de desenvolvimento (os do `.env.local`); no `production`, os do "Giro Prod". A chave é a pública (`sb_publishable_…`), que vai dentro do app de qualquer jeito; uma chave secreta faz o build parar. Pelo terminal:

     ```bash
     gh variable set CLOUDFLARE_PAGES_PROJECT --env development
     gh variable set EXPO_PUBLIC_SUPABASE_URL --env development
     gh variable set EXPO_PUBLIC_SUPABASE_KEY --env development
     ```

     e o mesmo com `--env production` e os valores de produção.

   Sem os secrets ou o nome do projeto, o deploy de um merge é pulado com um aviso, sem falhar; pedido à mão, falha.

4. **O primeiro deploy de cada destino** (o Pages só aceita um domínio depois de ter um deploy): rodar o workflow à mão uma vez com `development` e uma com `production` (ver abaixo).

5. **Os domínios** (feito em 17/12/2026, pela API da Cloudflare):

   - `girotimer.app`: domínio do projeto no Pages e um CNAME `girotimer.app → giro-enf.pages.dev` com proxy. É a produção (branch `main`).
   - `girotimer.dev`: domínio do projeto e um CNAME `girotimer.dev → dev.giro-enf.pages.dev`, **com o proxy ligado** (nuvem laranja). Sem o proxy, o domínio cai na produção.
   - `girotimer.com`, `girotimer.com.br` e os `www` dos três: um registro `AAAA 100::` com proxy (não aponta para lugar nenhum) e, em cada zona, uma Redirect Rule que manda para `https://girotimer.app` com o mesmo caminho e a mesma query, 301. Um mesmo app em dois domínios guardaria os tempos de cada um num banco separado no navegador, por isso os outros só redirecionam. O e-mail continua em `@girotimer.com` (MX e registros do Resend intactos).
   - `girotimer.dev` e as prévias (`*.giro-enf.pages.dev`) ficam atrás do Cloudflare Access, só para os e-mails liberados: ninguém de fora cria conta no Supabase de desenvolvimento achando que é o Giro de verdade. A organização Zero Trust se ativa no painel (**Zero Trust**, plano Free); depois, uma aplicação self-hosted com esses domínios, login por código no e-mail (One-time PIN) e uma política que inclui só os e-mails da equipe.

6. **Conferir**, nos dois domínios: os cabeçalhos (`curl -sI https://girotimer.app`: HSTS, CSP, COOP/COEP), entrar numa conta (cada domínio no seu Supabase) e o que falta no [GT-6](https://linear.app/bx7/issue/GT-6).

O HSTS vai com `includeSubDomains`: todo subdomínio de `girotimer.app` passa a abrir só por HTTPS (o `.app` e o `.dev` já são assim, pelos navegadores).

### Publicar

- **Desenvolvimento:** sai sozinho a cada merge. À mão: **Actions → Web deploy → Run workflow**, `development`.
- **Produção:** da `main`, à mão:

  ```bash
  gh workflow run web-deploy.yml --ref main -f target=production
  ```

  O resumo do job diz o domínio, o endereço desse deploy no `pages.dev` e o commit.

Quem está com o app aberto passa para a versão nova no momento seguro (docs/PLAN.md, "Web segura e resistente a deploys").

Para voltar atrás: no painel do Pages, **Deployments**, escolher um deploy anterior da produção → **Rollback**. Ou rodar o workflow de novo depois de reverter o commit na `main`. Nunca para um deploy sem as páginas de 404 (o deploy tem `_expo/404.html` nos arquivos; nenhum de antes da correção da tela branca, "fix: Answer a missing web file with a 404…"): ele responde a um arquivo que lhe falta com a página e 200, e a borda e o navegador a guardam por um ano no lugar do arquivo (docs/PLAN.md, "404 de verdade"). Muito menos para o de #63 (17/12/2026): o endereço do código dele ficou guardado com a página na borda da Cloudflare.

**O primeiro deploy com as páginas de 404** substitui o deploy de 1.0.1, que não as tem, e a `main` já traz outras mudanças do app (#69 em diante): os arquivos com hash ganham nomes novos. Nos minutos em que a rede da Cloudflare troca de deploy, um nome novo pedido onde só há o deploy anterior recebe a página, guardada por um ano, como em 17/12/2026. Para encurtar isso:

1. Publicar num horário de pouco uso.
2. Assim que o passo "Check the site" passar da espera (o site já serve o build novo), apagar todo o cache da zona `girotimer.app` (**Caching → Configuration → Purge Everything**): sai o que a troca deixou na borda.
3. Rodar a checagem daqui (abaixo) e ver tudo passar.

Quem abrir o Giro durante a troca ainda pode ficar com a página guardada no lugar de um arquivo. O `missing-code.js` conserta isso sozinho depois do passo 2, a não ser que ele mesmo tenha vindo errado (aí até 4 h, o Browser Cache TTL da zona) ou que o service worker tenha instalado a página do deploy anterior, que não tem o `missing-code.js` (aí até o deploy seguinte, fechando todas as abas do Giro). Do segundo deploy em diante o deploy anterior já tem as páginas de 404 e o `missing-code.js`, e nada disso volta.

Depois de publicar em produção, o workflow confere o site (`scripts/check-web-deploy.mjs`, passo "Check the site"): espera o site servir esse build, pede cada arquivo que o service worker do build guarda e exige que seja o que o nome diz (nunca a página no lugar de um `.js`), e pede um arquivo que não existe em `/_expo/` e em `/assets/`, que tem de dar 404 com `no-store`. Um arquivo errado é pedido de novo até quatro vezes, 10 s entre elas, antes de contar: enquanto o deploy se espalha, um pedido ainda pode chegar ao deploy anterior. Ele vê a parte da rede da Cloudflare a que o GitHub chega; para ver a de onde estão as pessoas, rodar daqui também:

```bash
node scripts/check-web-deploy.mjs https://girotimer.app
```

Se apontar a página no lugar de um arquivo: apagar esse endereço do cache da zona (**Caching → Configuration → Custom Purge → URL**, ou **Purge Everything**). Isso limpa só a borda; quem já recebeu a página se recupera sozinho na próxima tentativa, porque o `missing-code.js` pede o arquivo de novo por cima da cópia do navegador e conserta a do service worker (docs/PLAN.md, "Código que não chega"). Um `404` logo depois do deploy passa sozinho em segundos: ninguém guarda um 404, e a página recarrega até três vezes (1 s, 5 s, 20 s).
