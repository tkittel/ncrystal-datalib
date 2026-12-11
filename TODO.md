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
