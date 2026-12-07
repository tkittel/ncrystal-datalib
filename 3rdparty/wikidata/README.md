# Data from Wikidata

`covalent_radii.json` holds the covalent radii of the chemical elements
(in picometres), which the website uses to draw atoms in sizes which tell
them apart. They are not used for any physics.

## Origin

The values are those of the property "covalent radius"
([P14937](https://www.wikidata.org/wiki/Property:P14937)) of the chemical
elements in [Wikidata](https://www.wikidata.org), as retrieved on the date
given in the file. Where Wikidata holds several values for an element (as
for carbon and iron, whose radius depends on the kind of bond), the file has
their mean. Elements without a value in Wikidata are not in the file.

The file is written by `devel/bin/ncdatalibtool radii`, and is not to be
edited by hand. Wikidata can be edited by anyone, so look at the changes
when running the command again.

## Licence and attribution

Structured data from Wikidata is available under the Creative Commons CC0
1.0 Universal licence (https://creativecommons.org/publicdomain/zero/1.0/),
which waives all rights to it and asks for no attribution.
