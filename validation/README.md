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

- `kind`: `"total_xs"` is the only kind for now. It compares total cross
  sections per atom with measurements, as a function of neutron energy.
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
- `xmin`, `xmax` (eV), `ymin`, `ymax` (barn), all optional: limits of the
  axes. Without them, energies from 1e-5 to 10 eV are shown, and the cross
  section axis follows the curves and data.

Each `[[plot.data]]` table adds one measured data set, which is either of:

- `exfor`: the ID of an EXFOR subentry with measured total neutron cross
  sections (8 characters). The sample temperature is taken from EXFOR.
  Calculated, evaluated or derived values (EXFOR reaction codes with
  `CALC`, `EVAL`, `DERIV` or `RECOM`) are rejected.
- `literature`: the ID of a data set from a publication, kept in
  [`3rdparty/literature/`](../devel/pypath/ncdatalib/literature.py). Only for data
  which is not in EXFOR.

and can have:

- `divide_by` (optional): number to divide the measured values by, for
  measurements given per molecule or formula unit rather than per atom.
- `note` (optional): short text added to the label of the data.
- `extra` (optional): `true` for data shown on request.
- `extra_temperatures` (optional): temperatures (K) of the series of the data
  set shown on request, e.g. `[573, 673]`. Each must be that of a series.

Measurements on single crystals are best compared with a `bragg=0` curve,
and a `note` saying so.

After adding a reference to new EXFOR data, download it to the cache in
[`3rdparty/exfor/`](../3rdparty/exfor/) and check the result:

```
./devel/bin/ncdatalibtool fetch
./devel/bin/ncdatalibtool check
```
