# Validation plot definitions

One TOML file per material, named like its NCrystal data file but ending in
`.toml` (so `Al_sg225.toml` is about `Al_sg225.ncmat`). The website shows the
plots defined here, with the NCrystal curves calculated in the browser.

```toml
[[plot]]
kind = "total_xs"
cfg = ["", "temp=77K"]
comment = "Shown below the plot."
xrange = [1e-4, 1]
yrange = [5, 30]

[[plot.data]]
exfor = "22505003"
divide_by = 3
note = "Added to the label of the data."
```

A `[[plot]]` table defines one plot:

- `kind`: `"total_xs"` is the only kind for now. It compares total cross
  sections per atom with measurements, as a function of neutron energy.
- `cfg`: the NCrystal curves to show. Each entry is either cfg-string
  parameters for the material of the file (`""` for none), or a complete
  cfg-string including a file name.
- `comment`, `xrange` (eV) and `yrange` (barn) are optional.

Each `[[plot.data]]` table adds one measured data set:

- `exfor`: the ID of an EXFOR subentry with total neutron cross sections
  (8 characters). The sample temperature is taken from EXFOR.
- `divide_by` (optional): number to divide the measured values by, for
  measurements given per molecule or formula unit rather than per atom.
- `note` (optional): short text added to the label of the data.

After adding a reference to new data, download it to the cache in
[`3rdparty/exfor/`](../3rdparty/exfor/README.md) and check the result:

```
./devel/bin/ncdatalibtool fetch
./devel/bin/ncdatalibtool check
```
