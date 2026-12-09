# Data from the EXFOR library

Measured neutron cross sections from the EXFOR library of experimental
nuclear reaction data, which is maintained by the International Network of
Nuclear Reaction Data Centres (NRDC) under the auspices of the IAEA:

> N. Otuka et al., "Towards a More Complete and Accurate Experimental Nuclear
> Reaction Data Library (EXFOR): International Collaboration Between Nuclear
> Reaction Data Centres (NRDC)", Nuclear Data Sheets 120 (2014) 272-276,
> https://doi.org/10.1016/j.nds.2014.07.065

## Origin

The data is taken from the JSON version of EXFOR published by the IAEA
Nuclear Data Section at https://github.com/IAEA-NDS/exfor_json, which has
one file per EXFOR entry.

Each file here is named after an EXFOR subentry (5 characters for the entry,
3 digits for the subentry), and holds the parts of the upstream file which
concern that subentry: the bibliography of the entry (title, authors and
references), the date and number of its revisions, and the reaction and data
tables of the subentry. The contents of those parts are unchanged, but the
layout of the JSON text is different.

## Licence and attribution

The files in this folder are distributed under the Creative Commons
Attribution 4.0 International licence (CC BY 4.0,
https://creativecommons.org/licenses/by/4.0/), like the upstream files.

When using the data, cite the EXFOR subentry and the date of its last
update, as well as the original publication of the measurement (all found
in each file), and state that the data was reformatted.

## Maintenance

Do not edit the files by hand. They are written by the tool of this
repository:

```
./devel/bin/ncdatalibtool fetch            # download subentries missing here
./devel/bin/ncdatalibtool fetch --update   # download all again
./devel/bin/ncdatalibtool upstream         # compare all with upstream
```

A scheduled job (`.github/workflows/upstream.yml`) runs the comparison with
upstream. When EXFOR entries are revised, look at what changed before
updating the files. GitHub turns scheduled jobs off after 60 days without
activity in a repository, so check now and then that it still runs.
