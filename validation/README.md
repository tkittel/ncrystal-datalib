# Validation plot definitions

One TOML file per material, named like its NCrystal data file but ending in
`.toml` (so `Al_sg225.toml` is about `Al_sg225.ncmat`). The website shows the
plots defined here, with the NCrystal curves calculated when it is built.
What is shown at first is chosen by hand for each plot: curves and
measurements marked "extra" are shown on request.

```toml
[[plot]]
kind = "total_xs"
title = "Powders at low temperatures"
cfg = ["", "temp=77K"]
extra_cfg = ["temp=600K"]
comment = "Shown below the plot."
xmin = 1e-4
ymax = 30

[[plot.data]]
exfor = "22505003"
divide_by = 3
note = "Added to the label of the data."
extra_temperatures = [600]

[[plot.data]]
literature = "granada2021_mgh2"
extra = true
```

A `[[plot]]` table defines one plot:

- `kind`: what is compared with measurements (a guide to each kind is shown
  with its plots on the website):
  - `"total_xs"`: total cross sections per atom, against the neutron
    energy.
  - `"heat_capacity"`: heat capacities per atom, against the temperature:
    the harmonic heat capacity at constant volume from the phonon spectra
    (VDOS) of the material, compared with measured heat capacities at
    constant pressure. The plot can also show apparent Debye temperatures.
  - `"msd"`: mean squared displacements (along a direction) of each kind of
    atom, against the temperature, from the phonon spectra.
  - `"vdos"`: the phonon spectrum of each kind of atom, as NCrystal uses it,
    against the phonon energy.

  All atoms of the materials of `"heat_capacity"` and `"msd"` plots must
  have a phonon spectrum (that of the data file, or of the Debye model), and
  those of `"vdos"` plots one given in the data file: else building the
  website fails.
- `cfg`: the NCrystal curves to show. Each entry is either cfg-string
  parameters (`name=value`, separated by `;`) for the material of the file
  (`""` for none), which is taken from the standard data library
  (`stdlib::`), or a complete cfg-string, which starts with a data name
  (e.g. `"Al_sg225.ncmat;bragg=0"` or `"gasmix::He/1bar"`). Entries whose
  text before the first `;` has no `=` are complete cfg-strings.
- `extra_cfg` (optional): more curves like those of `cfg`, shown on request.
- `title` (optional): a few words telling the plot apart from the others of
  the material, shown in the title of the plot and in the overview at the
  top of the page. Without one, the overview tells the kind of plot, its
  number of curves and its data sets.
- `comment` (optional): text shown below the plot.
- `max_shown` and `max_shown_reason` (optional, together): a higher limit
  (at most 15) of the curves and series of measured data shown by default,
  and why (see [Many curves in one plot](#many-curves-in-one-plot)).
- `xmin`, `xmax`, `ymin`, `ymax`: limits of the axes, in the units of the
  plot (eV and barn, K and Boltzmann constants per atom, K and square
  angstrom, meV), all optional, except `xmin` and `xmax` in plots against
  the temperature: the range of the curves. Without them, energies from 1e-5
  to 10 eV are shown in `"total_xs"` plots, and other axes follow the curves
  and data.

Each `[[plot.data]]` table adds one measured data set, which is either of:

- `exfor`: the ID of an EXFOR subentry with measured total neutron cross
  sections (8 characters). The sample temperature is taken from EXFOR.
  Calculated, evaluated or derived values (EXFOR reaction codes with
  `CALC`, `EVAL`, `DERIV` or `RECOM`) are rejected.
- `literature`: the ID of a data set from a publication, kept in
  [`3rdparty/literature/`](../devel/pypath/ncdatalib/literature.py). Only for data
  which is not in EXFOR, and the only source of data other than cross
  sections. Its `quantity` must be one of the plot: `total_xs`,
  `heat_capacity`, `msd` or `debye_waller_b` (converted with B = 8π²⟨u²⟩),
  or `dos` (scaled to the area of the curve of its kind of atom, over the
  energies measured).

and can have:

- `divide_by` (optional): number to divide the measured values by, for
  measurements given per molecule or formula unit rather than per atom.
- `note` (optional): short text added to the label of the data.
- `extra` (optional): `true` for data shown on request.
- `extra_temperatures` (optional): temperatures (K) of the series of the data
  set shown on request, e.g. `[573, 673]`. Each must be that of a series.
  Not in plots against the temperature.
- `element` (`"msd"` and `"vdos"` plots only, and needed there): the kind of
  atom of the material whose data it is, as named in the data file (e.g.
  `"Al"`).
- `gamma` (`"heat_capacity"` plots only, optional): the range `[low, high]`
  of the Sommerfeld coefficient γ of the electronic heat capacity, in
  J/(K² mol) like the data (before `divide_by`): γT is subtracted from the
  measured values, with half the range of γ in their uncertainties. `[0, 0]`
  for insulators. Unless it is `[0, 0]`, `gamma_reference` (the DOI or URL
  of where γ comes from) or `gamma_reason` (where the range comes from) is
  needed.
- `gamma_reason` (`"heat_capacity"` plots only): without `gamma`, a sentence
  on why none is given (needed then).

Measurements on single crystals are best compared with a `bragg=0` curve,
and a `note` saying so.

After adding a reference to new EXFOR data, download it to the cache in
[`3rdparty/exfor/`](../3rdparty/exfor/) and check the result:

```
./devel/bin/ncdatalibtool fetch
./devel/bin/ncdatalibtool check
```

## Many curves in one plot

By default, a plot shows at most 6 curves and series of measured data (each
entry of `cfg`, and each series of the data sets not shown on request only);
`ncdatalibtool check` fails otherwise. Rather than raising the limit with
`max_shown`, consider:

- marking data sets or series `extra`, or entries `extra_cfg`: the default
  view should show where curves and data are expected to agree;
- making more plots (with a `title` each), e.g. by temperature.

Raise the limit only as a conscious decision, so as not to hide obviously
important data.
