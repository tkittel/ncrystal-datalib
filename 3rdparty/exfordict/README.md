# Names from the EXFOR dictionary

`codes.json` holds the names of the journals and conferences which the
references of the cached EXFOR entries (in [`../exfor/`](../exfor/README.md))
refer to by codes, so that the website can write the references out in full
(e.g. "Physical Review" for `PR`).

## Origin

The names are taken unchanged from the JSON version of the EXFOR dictionary
(dictionaries 5, journals, and 7, conferences), which is maintained by the
IAEA Nuclear Data Section and published at
https://github.com/IAEA-NDS/exfor_dictionary. Only the codes used are kept.

The file is written by `devel/bin/ncdatalibtool fetch`, and is not to be
edited by hand. `ncdatalibtool check` checks that it holds exactly the codes
used, and `ncdatalibtool upstream` that it is in sync with its source.

## Licence and attribution

The EXFOR dictionary in JSON is distributed under the MIT licence, given in
[`LICENSE`](LICENSE), with the copyright notice of the IAEA Nuclear Data
Section.
