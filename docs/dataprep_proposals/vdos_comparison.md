# Proposal: VDOS comparison plots

From ncrystal-dataprep. A new kind of validation plot: the VDOS curves of
a data file against curves from other sources for the same material, e.g.
an independent DFT calculation made in ncrystal-dataprep, or published
curves (calculated or measured). It shows end users how the curves of the
file compare with alternatives, as the cross section plots do with
measurements. (Comparisons with earlier versions of NCrystal files are not
for the website.)

## Data

`data/vdos/<name>.json` (next to this file), for the stdlib file
`<name>.ncmat`:

- `stdlib`: the data file.
- `curves`: a list, each with `label`, `element` (as in the data file),
  `origin` (how it was made), `energy_eV` and `density` (normalised to 1
  over energy).

The curves calculated in ncrystal-dataprep are our own work (like the data
files), so they are not 3rdparty data. Suggested home:
`validation/vdos/<name>.json`. Published curves would instead be
literature entries in `3rdparty/literature/`.

## Plot

```toml
[[plot]]
kind = "vdos"
element = "Al"        # optional for single-element materials

[[plot.data]]
vdos = "Al_sg225"     # all its curves for that element
```

- The VDOS of the element in the data file (from 0, as E^2 below the
  first point, as NCrystal does) and the other curves, all normalised, in
  1/meV against meV.
- Optionally in the legend: the msd at 293 K and the Debye temperature of
  each curve (as NCrystal calculates them), so differences show as
  numbers too.

Anisotropic materials may later get curves per principal axis of a site.
Those are left out for now.
