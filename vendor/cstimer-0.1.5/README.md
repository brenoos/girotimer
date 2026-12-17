# csTimer's source of cstimer_module 0.1.5

Giro's scramblers and their drawings come from the npm package
[`cstimer_module`](https://www.npmjs.com/package/cstimer_module) 0.1.5
(`apps/app/package.json`), a single file compiled from csTimer's source with
the Closure Compiler. This folder is that source, the Corresponding Source of
the package under the GPL-3.0, so that it goes with every copy of Giro's
source. Giro doesn't build or bundle anything from here: the app uses the
package from npm.

- Upstream: https://github.com/cs0x7f/cstimer, by Chen Shuang (cs0x7f).
- Commit: [`29fb88a28278ccf5ef6da6591fb2f31acffda9e0`](https://github.com/cs0x7f/cstimer/commit/29fb88a28278ccf5ef6da6591fb2f31acffda9e0)
  ("fix cstimer_module", 2026-02-27).
- License: GPL-3.0 only (`LICENSE`, as in the upstream repository; npm's
  metadata says `GPL-3.0`). `src/js/lib/isaac.js` carries its own MIT notice
  (Copyright (c) 2012 Yves-Marie K. Rinquin), kept in the file.

## Which commit

npm's metadata for 0.1.5 gives `gitHead` `89e884749d56d37b81cb15410504c3b9e8251b3b`,
but the package was published from a working tree with changes on top of it,
committed a minute later as `29fb88a` (its only parent is `89e8847`):
`npm_export/package.json` (version 0.1.5), `npm_export/testbench/en-us.js`
and `src/js/scramble/scramble.js`, which adds `mrbl` to the 3x3 scramblers.
Every file the package has besides the compiled one is identical to that
commit's `npm_export/`, and the compiled one has the `mrbl` line, which
`89e8847` doesn't.

## What is here

Unchanged copies of the files of that commit that the package is made of:

- `src/js/…`: the 33 files of `moduleSrc` in the `Makefile`, the input of the
  compiler.
- `Makefile`: the whole of csTimer's, whose `module` target builds the package.
- `npm_export/`: the rest of the package (README, types, `package.json`, the
  test bench), as published.
- `LICENSE`: csTimer's.

Not here: csTimer's other files (its web app), and the Closure Compiler
(`lib/compiler.jar` in the upstream repository, Apache-2.0), a general tool
that isn't part of the work.

## Building it

With Java and the upstream repository at that commit (for its
`lib/compiler.jar`), or this folder with the compiler copied to
`lib/compiler.jar`:

```bash
make module
```

which runs, with the files of `moduleSrc` in the order of the `Makefile`:

```bash
java -jar lib/compiler.jar --use_types_for_optimization --language_out STABLE \
  --charset UTF-8 --strict_mode_input \
  --define='DEBUGM=false' --define='DEBUGWK=false' \
  src/js/lib/utillib.js … src/js/worker.js \
  --isolation_mode IIFE --define='ISCSTIMER=false' \
  --js_output_file npm_export/cstimer_module.js
```

`npm_export/` is then the package (`npm pack` there). `node testbench/test.js`
in it prints scrambles of every type.
