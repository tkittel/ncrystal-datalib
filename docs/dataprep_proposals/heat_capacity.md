# Proposal: heat capacity plots

From ncrystal-dataprep. A new kind of validation plot: the heat capacity
of a material from the VDOS curves of its data file, against measured
values.

## Data

`data/heat_capacity/<table>.json` (next to this file): Cp of the crystal
in J/(mol K) per mol of atoms, from the NIST-JANAF Thermochemical Tables,
with `temperature_K`, `cp_J_per_mol_K` and the provenance fields used in
`3rdparty/` (`origin`, `url`, `doi`, `terms`, `retrieved`, `note`). The
terms are `publication-values`. Suggested home: `3rdparty/janaf/`, with
its own `provenance.json`. More sources (e.g. tables in publications) can
come later as literature entries.

## Plot

```toml
[[plot]]
kind = "heat_capacity"
cfg = [""]            # as for total_xs
tmax = 933            # K, e.g. the melting point

[[plot.data]]
janaf = "Al-001"
```

- Top: Cv(T) of each cfg as a line (harmonic, from the VDOS of each
  element: per atom, k_B x^2 e^x/(e^x-1)^2 with x=E/kT, weighted by the
  VDOS and summed over modes, i.e. 3 k_B N_A at high T), and the measured
  Cp as points.
- Bottom: Cv/Cp - 1 at the measured temperatures.
- A fixed comment: the calculation is Cv of harmonic phonons, the data is
  Cp. They differ by Cp-Cv = T V alpha^2 / kappa_T (a few % at room
  temperature) and by anharmonicity, both growing with T. Agreement at low
  T tests the VDOS, which is what matters.

For materials with Bragg scattering only (no VDOS) the plot does not
apply. For VDOS-Debye materials it shows Cv of the Debye model.

The plots of ncrystal-dataprep (e.g. `materials/Al_sg225/results/plots/
heatcapacity.svg` there) show the intended result.
