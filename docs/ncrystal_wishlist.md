# Wishes for the NCrystal repository

Changes in NCrystal which would help this repository. Each is meant to be
picked up on the NCrystal side, as a small feature branch there. Remove an
item once it is in an NCrystal release.

## MiniMC needs more stack than the Emscripten default

A plain Emscripten build of `ncrystal_core` (static library, `-O3`,
`-fwasm-exceptions`, linked into a module without `-sSTACK_SIZE`) crashes with
"memory access out of bounds" in the query `["mmc","run","Al_sg225.ncmat","",""]`.
Emscripten's default stack is 64 KB. With `-sSTACK_SIZE=128KB` the query
works. Creating materials, cross sections, dumps and the `browsedb` queries
all work with the default.

Ready for adoption as
[000600-minimc-stack.patch](../wasm/patches/000600-minimc-stack.patch):
MiniMC's work arrays (32 KB each) are on the heap instead of the stack, owned
by objects of each worker thread, and MiniMC runs with a 48 KB stack.

## Distribute plain WebAssembly builds via npm

The Pyodide wheels cover Python-in-the-browser, but not clients calling the C
API directly from JavaScript, such as the website here. The standard channel
for those is an npm package with the `.wasm` file and its JavaScript loader.
Until NCrystal publishes one, this repository builds NCrystal with Emscripten
itself, from NCrystal's development branch.

Open questions for such a package: which C functions to export, whether the
standard data library is embedded, and how optional plugins are handled.

## Usage from JavaScript without custom C code

Handles like `ncrystal_scatter_t` are structs passed by value, which is
awkward to call from JavaScript, so a client needs a small C shim today.
JSON queries are plain string-in, string-out. If the query handles of
NCrystal (`["handle",...]`) covered creating a process and evaluating its cross sections at
many energies (with results as arrays, like `ncrystal_fill_jsonarray`), a
JavaScript client would need no C code of its own.

## JSON queries for the properties of a material

Ready for adoption as [000100-info-queries.patch](../wasm/patches/000100-info-queries.patch),
which the website is built with: the Info queries by cfg-string
(`["info",KEY,MATCFGSTR,ARG...]`), and new keys `basic`, `composition`,
`phases`, `atominfos`, `dyninfos` and `hkl`.

Not covered yet, and likely wanted later: custom sections, plane normals and
the full lists of hkl indices, the text dump, and cross
sections (all but the first two are functions in `ncweb.c` today).

## Names of all elements

Ready for adoption as [000300-util-elements.patch](../wasm/patches/000300-util-elements.patch):
`["util","elements"]` gives the names of all 118 elements in order of Z (the
`atomdb` query only has those with data). NCrystal's Python module
`atomdata` then uses it instead of its own copy of the list.

## Recognised file extensions

Ready for adoption as
[000400-util-fileextensions.patch](../wasm/patches/000400-util-fileextensions.patch):
`["util","fileextensions"]` gives the file extensions of data files
which the factories and plugins loaded can read, so that the upload of the
website accepts them without a list of its own.

## Case of file extensions when browsing

Ready for adoption as
[000500-browse-extension-case.patch](../wasm/patches/000500-browse-extension-case.patch):
browsing data directories ignores the case of file extensions, as loading
already does ("Al.CIF" loaded but was not listed).

## Plugins depending on other plugins

Ready for adoption as
[000200-plugin-dependencies.patch](../wasm/patches/000200-plugin-dependencies.patch):
`depends_on_plugins` in the plugin database.

## Properties of the cfg-string parameters

The documentation of the parameters (`["matcfg","doc","json"]`) groups them
by NCrystal's internals (Info, Scatter, Absorption). To show them to users,
the website groups them itself, with a list of names. Properties on each
parameter would let all tools do this from NCrystal alone, e.g. whether it
is for experts, which materials it applies to (single crystals, CIF files),
a text for a default which is a special value (`temp=-1` is the temperature
of the material, `dcutoff=0` a choice made by NCrystal), and a short note
(`coh_elas` includes Bragg diffraction).

## Scattering length of helium

The internal database has a coherent scattering length of 3.26548 fm for
natural helium. A neutron interferometry measurement gave 3.0982(25) fm for
He-4 (Haun et al., Phys. Rev. Lett. 124, 012501 (2020),
[arXiv:1910.14155](https://arxiv.org/abs/1910.14155)), in agreement with
earlier transmission measurements. That is a 10% lower scattering cross
section, which is also what the measured total cross sections in
[the validation plot](../validation/He_Gas_STP.toml) show (13% below
NCrystal).

Suggested: update the value.

## Testing this website from NCrystal's CI

The build here takes the NCrystal repository and commit as parameters, so
that NCrystal's CI can build and test the website against a given NCrystal
branch, and a new NCrystal release is known to work with it.
