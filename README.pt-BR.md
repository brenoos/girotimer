<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.svg">
  <img alt="Giro" src="docs/images/banner-light.svg" width="100%">
</picture>

Um timer de speedcubing limpo, para iPhone, Android e web.

[English](README.md) | **Português**

</div>

O Giro é, antes de tudo, um timer. O scramble, o número, e o resto fora do caminho até você parar. Funciona sem internet e sem conta, e os seus tempos são seus para levar aonde quiser.

A marca é uma face 3x3 com ponteiros marcando três horas.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/desk-dark.png">
  <img alt="O Giro no computador: sessões à esquerda, o timer no meio e as estatísticas à direita" src="docs/images/desk-light.png">
</picture>

## O que ele faz

**Cronometre do seu jeito.** Segure e solte na tela ou na barra de espaço, com inspeção WCA opcional e avisos falados aos 8 e 12 s. Ou conecte um timer GAN ou QiYi por Bluetooth. Ou digite: `645` é 6.45 e `12344` é 1:23.44.

**Concentre-se.** O modo Zen deixa só o scramble e o número. Você também pode esconder o tempo durante a solve.

**Embaralhe pelas regras.** Os puzzles da WCA, do 2x2 ao 7x7, Pyraminx, Skewb, Megaminx, Square-1 e Clock, com os embaralhadores do csTimer e o desenho do puzzle embaralhado.

**Veja como você está indo.** Single, ao5, ao12 e ao100, e até ao1000 se quiser. Uma tendência para ler solve a solve, a distribuição dos tempos e cartões para compartilhar um recorde, uma média ou o treino do dia.

**Separe em sessões.** Uma para cada puzzle ou objetivo, cada uma com a sua cor de adesivo, que é a única cor de destaque na tela.

**Traga os seus tempos, e leve.** Importe do csTimer e do CubeTime. Exporte um backup completo ou uma planilha.

**Use em mais de um aparelho, se quiser.** Uma conta opcional, com código por e-mail e sem senha, mantém os mesmos tempos em todos.

Em português e inglês, claro e escuro.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/phones-dark.png">
  <img alt="O Giro no celular: o timer, os tempos e as estatísticas" src="docs/images/phones-light.png">
</picture>

## Em que pé está

O Giro está em desenvolvimento e ainda não foi publicado.

| Plataforma | Estado                                                        |
| ---------- | ------------------------------------------------------------- |
| Web        | Funcionando, também sem internet                              |
| iPhone     | Funcionando                                                   |
| Android    | Mesmo código, ainda não compilado nem testado                 |
| A seguir   | Smart cubes: o cubo ao vivo, conferência do scramble e splits |

O plano inteiro, com cada decisão até aqui, está em [docs/PLAN.md](docs/PLAN.md).

## Como rodar

É preciso ter o Node 22 ou mais novo e o [pnpm](https://pnpm.io/installation). Para o iPhone, também o Xcode.

```bash
pnpm install
```

Web:

```bash
pnpm run web
```

iPhone ou simulador. O Giro tem módulos nativos, então não roda no Expo Go:

```bash
pnpm run ios
```

A conta é a única parte que precisa de servidor. Sem ele, o resto funciona igual. Para configurar, copie `.env.example` para `.env.local` e siga [docs/SUPABASE.md](docs/SUPABASE.md). Para testar a conta sem servidor nenhum, `pnpm run account-server` inicia um substituto local.

Antes de enviar uma mudança:

```bash
pnpm run check:secrets && pnpm run lint && pnpm run typecheck && pnpm test && pnpm run build:web
```

## Como é feito

[Expo](https://expo.dev) e React Native, um código só para as três plataformas. SQLite no aparelho com Drizzle, Unistyles no visual, Reanimated no movimento e Supabase na conta opcional.

| Pasta           | O que tem                                                                        |
| --------------- | -------------------------------------------------------------------------------- |
| `src/core`      | As regras, em TypeScript puro: timer, médias, scrambles, timers Bluetooth e sync |
| `src/app`       | Rotas (Expo Router)                                                              |
| `src/ui`        | Telas, componentes e tokens de design                                            |
| `src/db`        | Esquema, migrações e a rede de segurança dos tempos na web                       |
| `src/bluetooth` | Timers Bluetooth: nativo e Web Bluetooth                                         |
| `src/state`     | Preferências, conta e o que está na tela                                         |
| `supabase`      | O SQL do servidor, com os testes, e os e-mails de login                          |

As convenções e os tropeços já encontrados estão em [AGENTS.md](AGENTS.md) (em inglês).

## Privacidade

Sem conta, os seus tempos nunca saem do aparelho, a não ser num arquivo que você exporte ou num cartão que você compartilhe. Com conta, ficam guardados só o seu e-mail, o seu idioma e as suas sessões e tempos, e você pode apagar tudo pelo app. Sem anúncios e sem rastreamento.

Nenhuma chave entra neste repositório, nem a pública. Uma verificação roda nos testes e no CI, e antes de cada commit depois de `git config core.hooksPath .githooks`.

## Agradecimentos

Ao [csTimer](https://github.com/cs0x7f/cstimer), de cs0x7f, pelos embaralhadores, e a todo mundo que o mantém vivo.

## Licença

[GPL-3.0](LICENSE) ou posterior. Partes vêm de outras obras, com as licenças delas: [third-party.txt](public/third-party.txt).

O Giro não é afiliado à World Cube Association.
