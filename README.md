<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/banner-dark.svg">
  <img alt="Giro" src="docs/images/banner-light.svg" width="100%">
</picture>

A clean speedcubing timer for iPhone, Android and the web.

**English** | [Português](README.pt-BR.md)

</div>

Giro is a timer first. The scramble, the number, and everything else out of the way until you stop. It works offline and without an account, and your solves are yours to take with you.

The mark is a 3x3 face with clock hands at three o'clock. In Portuguese, _giro_ is a turn.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/desk-dark.png">
  <img alt="Giro on a computer: sessions on the left, the timer in the middle and the stats on the right" src="docs/images/desk-light.png">
</picture>

## What it does

**Time your way.** Hold and release on the screen or the space bar, with optional WCA inspection and spoken 8 s and 12 s alerts. Or connect a GAN or QiYi timer over Bluetooth. Or type: `645` is 6.45 and `12344` is 1:23.44.

**Focus.** Zen mode leaves only the scramble and the number. You can also hide the time while you solve.

**Scramble by the rules.** The WCA puzzles, from 2x2 to 7x7, Pyraminx, Skewb, Megaminx, Square-1 and Clock, with csTimer's scramblers and a picture of the scrambled puzzle.

**See how you're doing.** Single, ao5, ao12 and ao100, and up to ao1000 if you want. A trend you read solve by solve, the distribution of your times, and cards to share a best, an average or a day of practice.

**Keep sessions apart.** One for each puzzle or goal, each with its sticker color, which is the only accent color on screen.

**Bring your times, and take them.** Import from csTimer and CubeTime. Export a full backup or a spreadsheet.

**Use it on several devices, if you like.** An optional account, with a code sent by email and no password, keeps the same solves everywhere.

In English and Brazilian Portuguese, light and dark.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/phones-dark.png">
  <img alt="Giro on a phone: the timer, the times and the stats" src="docs/images/phones-light.png">
</picture>

## Where it stands

Giro is in development and not published yet.

| Platform | State                                                          |
| -------- | -------------------------------------------------------------- |
| Web      | Working, also offline                                          |
| iPhone   | Working                                                        |
| Android  | Same code, not built or tested yet                             |
| Next     | Smart cubes: the live cube, scramble checking and solve splits |

The whole plan, with every decision so far, is in [docs/PLAN.md](docs/PLAN.md) (in Portuguese).

## Run it

You need Node 22 or newer and [pnpm](https://pnpm.io/installation). For iPhone, also Xcode.

```bash
pnpm install
```

Web:

```bash
pnpm run web
```

iPhone or simulator. Giro has native modules, so it doesn't run in Expo Go:

```bash
pnpm run ios
```

Accounts are the only part that needs a server. Without one, everything else works the same. To set it up, copy `.env.example` to `.env.local` and follow [docs/SUPABASE.md](docs/SUPABASE.md). To try accounts with no server at all, `pnpm run account-server` starts a local stand-in.

Before sending a change:

```bash
pnpm run check:secrets && pnpm run lint && pnpm run typecheck && pnpm test && pnpm run build:web
```

## How it's built

[Expo](https://expo.dev) and React Native, one codebase for the three platforms. SQLite on the device through Drizzle, Unistyles for the looks, Reanimated for the motion, and Supabase for the optional accounts.

| Folder          | What's there                                                                   |
| --------------- | ------------------------------------------------------------------------------ |
| `src/core`      | The rules, in plain TypeScript: timer, averages, scrambles, smart timers, sync |
| `src/app`       | Routes (Expo Router)                                                           |
| `src/ui`        | Screens, components and design tokens                                          |
| `src/db`        | Schema, migrations and the solves' safety net on the web                       |
| `src/bluetooth` | Smart timers: native and Web Bluetooth                                         |
| `src/state`     | Preferences, account and what is on screen                                     |
| `supabase`      | The server's SQL, with its tests, and the sign-in emails                       |

[AGENTS.md](AGENTS.md) has the conventions and the pitfalls found so far.

## Privacy

Without an account, your solves never leave your device, except in a file you export or a card you share. With one, only your email, your language and your sessions and solves are stored, and you can delete them all from the app. No ads and no tracking.

No key goes in this repository, not even a public one. A check runs in the tests and in CI, and before every commit after `git config core.hooksPath .githooks`.

## Thanks

To [csTimer](https://github.com/cs0x7f/cstimer), by cs0x7f, for the scramblers, and to everyone who keeps it going.

## License

[GPL-3.0](LICENSE) or later. Parts come from other works, under their own licenses: [third-party.txt](public/third-party.txt).

Giro is not affiliated with the World Cube Association.
