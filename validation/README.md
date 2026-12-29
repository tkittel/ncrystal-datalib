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

A file can also start with a short summary of the data file, shown at the
top of its page on the website: the main ideas and decisions behind it, what
it suits and its main limits, as plain text in one or two paragraphs
(separated by a blank line) of at most 1000 characters in all, with the
NCrystal release it was written for:

```toml
summary = """
Aluminium in its fcc structure ...
"""
summary_ncrystal = "4.4.7"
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
  - `"entropy"`: entropies per atom, against the temperature: the harmonic
    entropy from the phonon spectra of the material, compared with
    measured entropies. The plot can also show apparent Debye temperatures.
  - `"msd"`: mean squared displacements (along a direction) of each kind of
    atom, against the temperature, from the phonon spectra.
  - `"vdos"`: the phonon spectrum of each kind of atom, as NCrystal uses it,
    against the phonon energy. For data of quantity `gdos`, that of all
    atoms as weighted in neutron scattering, with the parameters of the data
    (without the curves of each kind of atom, if all data is such).
  - `"dispersion"`: data only (no `cfg`, `extra_cfg`, `xmin` or `xmax`):
    phonon energies against the reduced wave vector, along the directions
    of `directions`, drawn one after the other, with a legend entry
    for each data set. Pointing at a series highlights it (and those with
    the same label of the branch), and a click keeps that. Energies at the
    zone centre (direction `"Gamma"`) are drawn at the start of the path,
    and sound velocities as short lines from the start of their direction
    (E = ħvq).
  - `"uij"`: anisotropic displacements (U11, U33, ... as in CIF files) of
    sites, against the temperature, as NCrystal makes them from the uij of
    a site in the data file and its phonon spectrum: a curve for each site
    and component of the data. Building the website fails if the data file
    has no uij for a site of the data.

  All atoms of the materials of `"heat_capacity"`, `"entropy"` and `"msd"`
  plots must have a phonon spectrum (that of the data file, or of the Debye
  model), and those of `"vdos"` plots one given in the data file: else
  building the website fails.
- `directions` (`"dispersion"` plots only, and needed there): the
  directions of the wave vector, as named in the data (e.g. `"Gamma-Z"`), in
  the order drawn. Each needs data, and all data must be along them (or at
  `"Gamma"`). With data at `"Gamma"`, the first must start there (its name
  with `"Gamma"`), as must those with sound velocities.
- `direction_vectors` (`"dispersion"` plots with sound velocities, needed
  there): for each direction with sound velocities, the wave vector at a
  reduced wave vector of 1, in reciprocal lattice units of the material,
  e.g. `{ "Gamma-Z" = [0, 0, 1], "Gamma-K" = [1, 1, 0] }`.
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
- `no_data_reason` (`"vdos"` plots only): without `[[plot.data]]`, a
  sentence on why there is no measured data, shown below the plot (needed
  then). Plots of other kinds need at least one data set.
- `max_shown` and `max_shown_reason` (optional, together): a higher limit
  (at most 15) of the curves and series of measured data shown by default,
  and why (see [Many curves in one plot](#many-curves-in-one-plot)).
- `xmin`, `xmax`, `ymin`, `ymax`: limits of the axes, in the units of the
  plot (eV and barn, K and Boltzmann constants per atom, K and square
  angstrom, meV), all optional, except `xmin` and `xmax` in plots against
  the temperature: the range of the curves. They must be positive, except
  `ymin` and `ymax` of kinds with a linear y-axis (`"msd"`, `"vdos"`,
  `"dispersion"` and `"uij"`). Without them, energies from 1e-5
  to 10 eV are shown in `"total_xs"` plots, and other axes follow the curves
  and data.

Each `[[plot.data]]` table adds one data set (at most once per plot),
measured or calculated
(e.g. from DFT, other codes or evaluations, shown as open circles marked
"(calculated)"), which is either of:

- `exfor`: the ID of an EXFOR subentry with total neutron cross sections (8
  characters). The sample temperature is taken from EXFOR. Values which are
  not measured (EXFOR reaction codes with `CALC`, `EVAL`, `DERIV` or `RECOM`)
  are shown as calculated, with the code (e.g. "(calculated, EVAL)").
- `literature`: the ID of a data set from a publication, kept in
  [`3rdparty/literature/`](../devel/pypath/ncdatalib/literature.py) (with
  `"calculated": true` for values which are not measured). Only for data
  which is not in EXFOR, and the only source of data other than cross
  sections. Its `quantity` must be one of the plot: `total_xs`,
  `heat_capacity`, `entropy`, `msd` or `debye_waller_b` (converted with
  B = 8π²⟨u²⟩),
  `dos` (scaled to the area of the curve of its kind of atom, over the
  energies measured), `gdos` (likewise, of all atoms together),
  `dispersion` (with optional labels of branches),
  `sound_velocity` (in `"dispersion"` plots) or `uij`.

and can have:

- `divide_by` (optional): number to divide the measured values by, for
  measurements given per molecule or formula unit rather than per atom.
- `note` (optional): short text added to the label of the data.
- `extra` (optional): `true` for data shown on request.
- `extra_temperatures` (optional): temperatures (K) of the series of the data
  set shown on request, e.g. `[573, 673]`. Each must be that of a series.
  Not in plots against the temperature.
- `element` (`"msd"` and `"vdos"` plots only, and needed there, except for
  data of quantity `gdos`): the kind of
  atom of the material whose data it is, as named in the data file (e.g.
  `"Al"`).
- `gamma` (`"heat_capacity"` and `"entropy"` plots only, optional): the
  range `[low, high]` of the Sommerfeld coefficient γ of the electronic
  heat capacity, in J/(K² mol) like the data (before `divide_by`): γT (the
  electronic heat capacity and entropy) is subtracted from the measured
  values, with half the range of γ in their uncertainties. `[0, 0]`
  for insulators. Unless it is `[0, 0]`, `gamma_reference` (the DOI or URL
  of where γ comes from) or `gamma_reason` (where the range comes from) is
  needed.
- `gamma_reason` (`"heat_capacity"` and `"entropy"` plots only): without
  `gamma`, a sentence
  on why none is given (needed then).
- `line` and `line_reason` (calculated values only, optional, together):
  `line = true` draws the values as a dotted line rather than as points,
  after checking that they are dense and without noise (sparse tables give
  misleading corners), with a sentence on that check. The points of each
  series must be strictly increasing.
- `vdos_of_cfg` or `vdos_of_datafile` (calculated phonon dispersions only,
  optional): what has the phonon spectra which come from the same
  calculation: an entry as in `cfg` (e.g. `""` for the standard data
  library), or a `[[datafile]]` (its `file` or `literature`). Building the
  website fails if it has no phonon spectra.
- `branch_reason` (calculated phonon dispersions with labels of branches,
  needed there, and only there): how the labels were matched to the
  published ones. Series with the same label are highlighted together.
  Optional for sound velocities.

Measurements on single crystals are best compared with a `bragg=0` curve,
and a `note` saying so.

A `[[plot.from_vdos]]` table (`"heat_capacity"`, `"entropy"` and `"msd"`
plots only)
adds curves made by NCrystal from phonon spectra, measured or calculated,
given as literature data of quantity `dos` with one series:

```toml
[[plot.from_vdos]]
vdos = [ { literature = "author2020_mgh2_mg", element = "Mg" },
         { literature = "author2020_mgh2_h", element = "H" } ]
extra = true      # optional: shown on request
```

`element` is the kind of atom of the material, as named in its data file.
`"msd"` plots get a curve for each; `"heat_capacity"` and `"entropy"` plots
one, which needs
a spectrum of each kind of atom, weighted by their fractions in the
material (else building the website fails).

A `[[datafile]]` table (at the top level of the file, not in a plot) adds
the curves of another NCrystal data file of the material to each of its
plots, for the entries of `cfg` and `extra_cfg` which are of the data file
of the material (with its name replaced):

```toml
[[datafile]]
file = "Al_sg225_dft.ncmat"   # in validation/datafiles/, ours
label = "DFT"
reason = "Phonons from DFT: closer to the measured heat capacity."
extra = true                  # optional: shown on request
```

The file is either ours, in [`datafiles/`](datafiles/) under the licence of
this repository (`file`), or from elsewhere: then `literature` instead of
`file` names literature data holding it (see
[`literature.py`](../devel/pypath/ncdatalib/literature.py)), with its
provenance. Only `.ncmat` files: data in other forms (e.g. CIF files) is
first converted and checked by whoever adds it.

After adding a reference to new EXFOR data, download it to the cache in
[`3rdparty/exfor/`](../3rdparty/exfor/) and check the result:

```
./devel/bin/ncdatalibtool fetch
./devel/bin/ncdatalibtool check
```

## Many curves in one plot

By default, a plot shows at most 6 curves and series of data;
`ncdatalibtool check` fails otherwise. Of those not shown on request only,
it counts:

- the curves of each entry of `cfg`: one for each kind of atom of the data
  in `"msd"` and `"vdos"` plots (and for each set of parameters of data of
  quantity `gdos`), one for each site and component of the data
  in `"uij"` plots, else one;
- as many again for each data file;
- the curves from phonon spectra: one for each kind of atom in `"msd"`
  plots, else one for each `[[plot.from_vdos]]`;
- each series of the data sets, but in `"dispersion"` plots each data set.

Rather than raising the limit with `max_shown`, consider:

- marking data sets or series `extra`, or entries `extra_cfg`: the default
  view should show where curves and data are expected to agree;
- making more plots (with a `title` each), e.g. by temperature.

Raise the limit only as a conscious decision, so as not to hide obviously
important data.
