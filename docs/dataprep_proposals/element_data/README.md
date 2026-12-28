# Proposal: element data of NCrystal (Al, Ca, Xe)

From ncrystal-dataprep. Investigations of NCrystal's built-in element data
(`ncrystal_core/src/atomdb/NCAtomDB.cc`), one report per element, for the
maintainer to decide on changes. The Ca and Xe changes are agreed, and are
now in the NCrystal development branch.

| Element | Recommendation | Report |
| --- | --- | --- |
| Al | keep (b 3.449 fm, sigma_inc 0.0082 b) | [Al.md](Al.md) |
| Ca | revert "Fix 3": b 4.70 fm, sigma_inc 0.05 b, Ca-40 4.80 fm | [Ca.md](Ca.md) |
| Xe | "Fix 2": sigma_inc 1.30 b instead of 1.16133 b (bound sigma_s 4.344 b), b 4.92 fm kept | [Xe.md](Xe.md) |

- Al: the 1.2% gap to the free cross section of Koester et al. 1979 is
  mostly the neutron-electron term, which that value contains and
  NCrystal does not model. sigma_inc of 0.008 to 0.011 b is measured
  directly four times.
- Ca: the 2019 value (5.795 fm) rests on one transmission measurement of
  wet CaCO3 powder in which Ca is 16% of the signal. All direct b
  measurements give 4.60 to 4.90 fm, the CaF2 diffraction ratio gives
  4.70(4) fm, and Ca metal transmission fits 4.70 fm. With 5.795 fm,
  b(Ca) equals b(O) within 0.01 fm, so the odd reflections of CaO
  vanish. The current validation plot of Ca_sg225 uses the 2019 data.
- Xe: "Fix 2" took the 3.04 b coherent cross section of a table row for
  an incoherent length in fm. Two measurements of the Xe/Ne scattering
  ratio give bound 4.31 to 4.34 b, against 4.203 b now.

## Neutron-electron scattering

NCrystal leaves out the neutron-electron interaction, b_ne =
-1.32(4)e-3 fm per electron. Its amplitude, Z b_ne times (1 - f(Q)/Z) with
f the X-ray form factor, adds to the nuclear one at large momentum
transfer, changing cross sections by about 2 Z |b_ne| (1 - f(Q)/Z) / b:
at eV energies (f near 0) about +1% for Al and Ca, +2.3% for Pb. Free
cross sections measured at eV energies (e.g. Koester's) contain it, so
comparisons of NCrystal with them must correct for it before calling
element data wrong. Modelling it in NCrystal is a separate decision.
