# Data from publications

Measured neutron cross sections from publications, for measurements which
are not available in the EXFOR library (data which is in EXFOR belongs in
[`../exfor/`](../exfor/README.md) instead).

## Licence and attribution

There is no common licence for the files in this folder. Each file names
the publication its values come from, says how the values were obtained
(`origin`), and states the terms which apply to them (`licence`). When
using the data, cite the publication.

## Format

One JSON file per data set, named after its ID (lower case letters, digits
and underscores, e.g. first author, year and material):

```json
{
 "id": "author2000_al",
 "reference": {
  "authors": ["A.Author", "B.Author"],
  "title": "Title of the publication",
  "publication": "A Journal 1 (2000) 2-3",
  "year": 2000,
  "doi": "10.1234/5678",
  "url": "https://example.org/"
 },
 "origin": "What was measured, and how the values were obtained.",
 "licence": "The terms which apply to the values.",
 "series": [
  {
   "temperature_K": 293.0,
   "energy_eV": [0.001, 0.002],
   "xs_barn": [3.0, 2.0],
   "xs_err_barn": [0.1, 0.2]
  }
 ]
}
```

- `reference` needs at least one of `doi` and `url`.
- `series` has one item per sample temperature. `temperature_K` and
  `xs_err_barn` can be left out if not known.
- Values are kept as published, e.g. per molecule. Conversion to values per
  atom is done where the data is used (`divide_by` in the files of
  [`validation/`](../../validation/README.md)).

The files are edited by hand, and checked by
`./devel/bin/ncdatalibtool check`.
