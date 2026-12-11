# Contributing to ncrystal-datalib

Contributions to ncrystal-datalib are very welcome, whether they are questions,
bug reports, more reference data, documentation fixes, or code. Everyone taking
part is expected to follow our [code of conduct](CODE_OF_CONDUCT.md).

## Questions, bugs, and ideas

This repository has no issue tracker of its own. Please report bugs and
feature requests, for NCrystal as well as for the website, the validation files
or the tools in this repository, in the [NCrystal issue
tracker](https://github.com/mctools/ncrystal/issues), and ask questions in the
[Q&A section](https://github.com/mctools/ncrystal/discussions/categories/q-a)
of the NCrystal Discussions forum. Before starting on a larger change, please
open an issue or a discussion first, so we can agree on the approach.

## Pull requests

- Base pull requests on the `main` branch.
- Keep each pull request to one topic, and add tests where it makes sense.
- Reference data from other sources is kept as a copy in
  [3rdparty/](3rdparty/), under the terms of its source. It is only accepted
  under terms listed in
  [`terms.py`](devel/pypath/ncdatalib/terms.py), with its origin and terms
  in the fields checked by `./devel/bin/ncdatalibtool check` (see
  [`provenance.py`](devel/pypath/ncdatalib/provenance.py)).

All other contributions are included under the same [Apache 2.0
license](LICENSE) as the rest of ncrystal-datalib.

## Developer tools

The developer tool is `devel/bin/ncdatalibtool`. It checks the validation
definitions and the data in `3rdparty/`, downloads new reference data, and
writes the data files of the website. Before committing, please run:

- `./devel/bin/ncdatalibtool check`: checks of `validation/` and `3rdparty/`,
- `python3 -m ruff check` and `python3 -m pytest tests`: checks and tests of
  the Python code,
- in `web/`: `npm run check`, `npm test`, and `npm run build && npm run e2e`:
  checks and tests of the website (after building the WebAssembly module with
  `./wasm/build.py`).

`ncdatalibtool --help` lists its other modes, and [AGENTS.md](AGENTS.md)
describes the layout of the repository and all commands.

## AI-assisted contributions

Contributions made with the help of AI tools are welcome, but commits and pull
requests must be authored by people, not by agent or bot accounts. The author is
responsible for the contribution, and must understand and have tested it.
Please do not use `Co-Authored-By` lines or "Generated with" lines in commits
made with AI tools. Use `Assisted-by` instead, for example:

```
Assisted-by: claude-code:claude-opus-5.5
```
