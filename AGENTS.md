# AGENTS.md

This file provides guidance to AI agents when working with code in this repository.

## Purpose

`ncrystal-datalib` has two roles:

- **Website**, served by GitHub Pages from the `main` branch: an interactive explorer for NCrystal materials and cfg-strings. NCrystal runs in the browser as WebAssembly behind a TypeScript GUI, in which one can browse the standard data library, edit cfg-strings, and view cross sections, MiniMC plots, validation plots, etc.
- **Validation of the standard data library**: input and reference files, and the scripts using them. The resulting plots are shown on the website.

## Status

Early development: a first version of the website is in place, and the reference data has not yet been curated carefully. Decisions and their reasons are recorded in `docs/design.md`, and wishes for changes in NCrystal are best implemented as patches or otherwise recorded in `docs/ncrystal_wishlist.md` for reference.

## Layout and workflow

- `wasm/`: `build.py` builds NCrystal (sources named in `ncrystal.toml`, changes not yet in NCrystal in `patches/`) and the plugins of its plugin database as a WebAssembly module.
- `web/`: the website (Vite, TypeScript). `src/` has three layers which only depend downwards: `engine/` (NCrystal in workers), `model/` (what to show, as plain data) and `view/` (GUI). Unit tests are next to the sources, browser tests in `e2e/`.
- `validation/`: definitions of the validation plots (format in `validation/README.md`).
- `3rdparty/`: data from other sources, with its provenance in each folder's `provenance.json` (in the files themselves for `literature/`).
- `devel/`: the developer tool `ncdatalibtool`, with its tests in `tests/`.
- `.github/`: CI, which also publishes the website from `main`.

```
./wasm/build.py                  # build the WebAssembly module (needs an activated Emscripten SDK; uses ccache if installed)
./wasm/build.py --src <dir>      # same, from a local NCrystal source directory (with wasm/patches/ applied)
./wasm/build.py --quick ...      # same, but with the NCrystal library of an earlier run (after changes to wasm/ncweb_plugins.cc or for other plugins)
./wasm/build.py --only A.ncmat,B.ncmat  # same, with only these stdlib data files and no plugins (a small build for previews; see its --help)
cd web
npm ci                           # install dependencies
npm run dev                      # serve the website locally while developing
npm run check                    # type check, lint and formatting check ("npx biome check --write" fixes formatting)
npm test                         # unit tests
npm run build && npm run e2e     # build the website, and test it in a browser
cd ..
python3 -m ruff check            # lint the Python code
python3 -m pytest tests          # test the Python code
./devel/bin/ncdatalibtool check  # check validation/ and 3rdparty/ (no network needed)
./devel/bin/ncdatalibtool fetch  # download data referred to in validation/ but not yet in 3rdparty/
./devel/bin/ncdatalibtool upstream  # check that 3rdparty/exfor/ is in sync with its source
./devel/bin/ncdatalibtool radii  # download the covalent radii of the elements again
./devel/bin/ncrystal-ci <ncrystal-src>  # what NCrystal's CI runs: build with those sources and run the tests (--plugins: build.py --strict for all plugins)
```

- The module must be built before anything in `web/` works. Generated files (in `web/src/engine/generated/` and `web/public/`) are written by the build and the npm scripts, and not committed.
- The browser tests need a Chromium for Playwright (`npx playwright install chromium`), or the path of an installed one in `NCDATALIB_CHROMIUM`.
- Problems known when the site is built (e.g. NCrystal failing for a cfg-string of a validation plot) stop the build with a clear error message: they are never shown on the site, so they are caught before anyone looks at a build. The one exception is plugins, which are less under our control: one which fails is left out, with the reason noted.
- Run the checks and tests before committing.

## Relation to NCrystal

- NCrystal code and the stdlib `.ncmat` data files live in the NCrystal repository, not here. This repository uses an NCrystal build.
- The website is built from the `main` branch of `mctools/ncrystal` (set in `wasm/ncrystal.toml`). The exception, for these early days of development here: it is built from the branch `tk_volatile` of `tkittel/ncrystal`.
- Only the latest NCrystal release is supported, starting with 5.0.0 (the technical requirement is version >= 4.4.7, which includes the development version leading up to it). Read the `AGENTS.md` of the NCrystal repository before working with that code.
- The website calls the NCrystal C API (mainly its JSON queries) directly from TypeScript. Those queries can change between NCrystal versions, so anything used must be covered by tests here (these tests will eventually be run in NCrystal's CI as well to detect issues for the website already during development, so test coverage is extremely important).
- If work here needs a change in NCrystal, never touch existing branches there (unless instructed to of course): make the change as a patch in `wasm/patches/` (see its `README.md`), written and tested to NCrystal's own standards, to be handed over for adoption.
- Never work around bugs in NCrystal here: fix them with a patch in `wasm/patches/` instead. The same people work on both projects, so fixes are meant to go upstream, and the patches make that practical.
- Never parse cfg-strings (nor take them apart or read values from them) in code here: always ask NCrystal, e.g. with the `["matcfg","decode",CFGSTR]` and `["matcfg","normalise",CFGSTR]` queries. If NCrystal does not offer what is needed, propose a patch.
- The website must never rely on the internals of plugins (their code, data formats or physics), only on what NCrystal offers for all of them. To show more of what a plugin does, use NCrystal's general functions or propose a patch for NCrystal or the plugin.
- Use relative links for links within this repository.

## Conventions

- Follow DRY, KISS and YAGNI. Keep all prose simple and short: documentation, comments, commit messages. Comments should be terse: enough for a clever developer or AI to reconstruct the reasoning.
- No prose on the website: labels and the shortest notes only. Its users are physicists, not NCrystal developers: explain what is particular to NCrystal, never general physics.
- Use the standard technical term where there is one (e.g. "file extension", "kinematic limit", "energy transfer"), never a paraphrase of it, in texts on the website, code, comments and docs.
- Cfg-strings shown in texts, titles and legends are in double quotes (`quoted` in `web/src/model/materials.ts`), which tell users that they are strings to be pasted elsewhere. Input fields and what copy buttons copy have no quotes.
- Most use is on desktops. On touch screens and phones, everything shown and every control must be reachable (never only by hovering), and pages must not scroll sideways. Conveniences on top of that, such as highlighting on hovering, may be missing or simpler there. Check new layouts at phone width too.
- Prefer British English spellings in code, comments and docs.
- Every source file carries the licence banner, identical to the one used in the NCrystal repository (not configuration files such as JSON, TOML and YAML files).
- TypeScript: strict mode, formatted by Biome. Python: Python 3.11, linted by ruff.
- Never copy code into the repository from outside sources (books, other libraries, websites), nor base code on them. Provenance and legality is of the utmost importance. If a general well known algorithm needs implementation, do not implement it based on anyone elses code - preferably suggest a cleanroom implementation based on published and public concepts and outlines.
- Reference data from other sources goes into `3rdparty/` only under terms listed in `devel/pypath/ncdatalib/terms.py`. Adding to that list needs a deliberate decision: a licence qualifies only if it allows keeping copies in this public repository, reformatting and converting them, and showing them on the website to anyone. Provenance (origin with DOI or URL and entry ids, terms, and where a licence is stated) goes in the folder's `provenance.json`, or in the file itself for `literature/`, in the fields that `ncdatalibtool check` enforces. Other notes for us go under `internal_note`, which the website never shows.
- Many materials still lack reference data, or the reference data they have is inadequate, which is a real flaw: adding good-quality measurements where they are missing or inadequate is important, and if needed simply extend the tooling where it cannot handle them yet.
- Keep the repository small: no large or generated files without a deliberate decision.
- The marker word spelled "fix"+"me" is for work-in-progress notes. Don't add new ones unless asked.
- AI agents: never commit anything without an explicit go-ahead.
- Code in the NCrystal repo (and this AGENTS.md file) is developed under a higher level of scrutiny than code in this repo. So never start any work on NCrystal (patches or code changes), without an explicit go-ahead from the maintainer for that specific work. A question, an agreement on a design, a request to investigate, or an agreement with part of a proposal is not a go-ahead. Restate the whole plan and ask if you can go ahead with it first.
- Never refer to commit hashes in either commit messages or repo contents. Assume history might get rewritten and those hashes might change. Avoid "war-stories" in code comments or commit messages: keep them brief and describe just what is needed.

## AI agents: attribution

- An AI agent is never the author or committer of a commit: both are the human who requested the work. The agent is credited only by a final `Assisted-by: <agent name and version> <email>` (preferably lower cased) trailer, never by `Co-Authored-By` or similar lines. PR and issue texts and comments written by an agent must end with the same `Assisted-by` line.
- Never refer to agent sessions anywhere (commits, PR/issue texts and comments, code and code comments, docs): no session links or IDs, no "Generated with ..." lines, and no references to discussions, studies or results that only exist in a session. Refer instead to the code itself, or to published material (e.g. a study committed to a repository).
