# Wishes for the NCrystal repository

Changes in NCrystal which would help this repository. Each is meant to be
picked up on the NCrystal side, as a small feature branch there. Remove an
item once it is on NCrystal's main branch.

## Distribute plain WebAssembly builds via npm

The Pyodide wheels cover Python-in-the-browser, but not clients calling the C
API directly from JavaScript, such as the website here. The standard channel
for those is an npm package with the `.wasm` file and its JavaScript loader.
Until NCrystal publishes one, this repository builds NCrystal with Emscripten
itself, from the NCrystal sources named in
[ncrystal.toml](../wasm/ncrystal.toml).

As discussed for such a package: the standard data library embedded, no
plugins, the C functions of the JSON queries exported, and a small JavaScript
layer like `web/src/engine/ncquery.ts` here (arrays, errors, query handles).
Mostly a service to others, and a check that the queries cover what a
JavaScript client needs.

## Properties of the cfg-string parameters

The documentation of the parameters (`["matcfg","doc","json"]`) groups them
by NCrystal's internals (Info, Scatter, Absorption). To show them to users,
the website groups them itself, with a list of names. Properties on each
parameter would let all tools do this from NCrystal alone, e.g. whether it
is for experts, which materials it applies to (single crystals, CIF files),
a text for a default which is a special value (`temp=-1` is the temperature
of the material, `dcutoff=0` a choice made by NCrystal), and a short note
(`coh_elas` includes Bragg diffraction).

## The lux parameter

`lux` is a "pseudo" parameter: it sets `elaslux`, `vdoslux` and `knllux` to
one level, and normalising a cfg-string replaces it by those three. So a
cfg-string with `lux` can not be shown as written once one of the three is
set as well, and tools must know which parameters it sets (the website lists
them itself, in [cfgparams.ts](../web/src/model/cfgparams.ts)). To be
considered: whether one level with the three as overrides would serve better,
e.g. with `lux` as a parameter of its own which the three default to. Also
wished for: the levels and their names from NCrystal (e.g. in the
documentation of the parameters), and which levels are not meant for ordinary
use (0 and 6), so that tools need not keep their own labels (the website
has provisional ones).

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

## The licence of ncrystal-extra

The `LICENSE` files of `mctools/ncrystal-extra` (also those of its plugins
WaterData and UraniumOxideData) start with "The Apache 2.0 license is
reproduced in the following. See the NOTICE file for important details of
how it applies to the distributed NCrystal code.", copied from an old
`LICENSE` file of NCrystal. The repository has no `NOTICE` file, so the
note should go, leaving the plain Apache 2.0 text.
