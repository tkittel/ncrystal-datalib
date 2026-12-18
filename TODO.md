# TODO

Notes for the maintainer. Changes to this file are always committed on
their own, never together with other changes.

## Data that looks wrong

- Al2O3, EXFOR 14302002 (in [validation/Al2O3_sg167_Corundum.toml](validation/Al2O3_sg167_Corundum.toml)):
  about a factor 10 below the other measurements and the curves, even with
  `divide_by = 5`.
- EXFOR 30528 (Grabcev 1979, single crystals of Al, Si, Zn, Ge, Pb): now
  marked "single crystal", but plotted with the default curves rather than
  with `bragg=0` ones as [validation/README.md](validation/README.md) suggests.

## Website

- Validation curves: store them as NCrystal's `isomacroxstable` tables
  (few points, exact at Bragg edges) rather than on a grid
  ([web/scripts/validationcurves.ts](web/scripts/validationcurves.ts)). This
  needs a patch first, so that the tables can also be made for parts of the
  cross section (e.g. without absorption) and per atom.
- The lux dropdown in the panel of parameters: its labels of the levels are
  provisional and need discussion, as does how NCrystal handles `lux` itself
  (see [docs/ncrystal_wishlist.md](docs/ncrystal_wishlist.md)).
- NCrystal: `sccutoff` and `mosprec` should follow `elaslux` (as the automatic
  `dcutoff` does), and then go under "Advanced" in the panel of parameters
  rather than "Single crystals".
