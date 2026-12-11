# Data from other sources

Copies of data published by others, kept here so that the website and the
validation do not depend on other services being available, and so that
changes upstream are noticed.

The Apache 2.0 licence of the rest of this repository does **not** apply
here. Each folder has a `README.md` stating where its data comes from, and
the licence and attribution which apply to it. Data is only kept on a basis
known to the tooling ([`bases.py`](../devel/pypath/ncdatalib/bases.py)): a
licence on its short list, or numerical values from a publication which is
cited, or values given for use here by one of their authors. The website
shows where each data set comes from and its basis, on a page linked from
each plot with the data.

- [`exfor/`](exfor/README.md): measured cross sections from the EXFOR
  library (CC BY 4.0). Written by `devel/bin/ncdatalibtool`, not to be
  edited by hand.
- [`exfordict/`](exfordict/README.md): names of journals and conferences
  from the EXFOR dictionary (MIT), for the references of EXFOR entries.
  Written by `devel/bin/ncdatalibtool`, not to be edited by hand.
- [`literature/`](literature/README.md): measured cross sections from
  publications, for data which is not in EXFOR. Each file states its own
  origin and basis.
- [`wikidata/`](wikidata/README.md): covalent radii of the elements from
  Wikidata (CC0 1.0), for drawing atoms. Written by
  `devel/bin/ncdatalibtool`, not to be edited by hand.
