<p>
  <a href="https://github.com/mctools/ncrystal-logo">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/mctools/ncrystal-logo/main/svg/ncrystal-logo-dark.svg">
      <img alt="NCrystal logo" src="https://raw.githubusercontent.com/mctools/ncrystal-logo/main/svg/ncrystal-logo.svg" width="420">
    </picture>
  </a>
</p>

ncrystal-datalib
================

Interactive explorer for [NCrystal](https://github.com/mctools/ncrystal)
materials and cfg-strings, with validation of the standard data library.

**Status: early development.** A first version of the website is at
https://tkittel.github.io/ncrystal-datalib/.

What this is
------------

NCrystal is a library for thermal neutron transport in crystals and other
materials. It ships with a standard library of validated material data files,
and materials are selected and tuned with cfg-strings such as
`Al_sg225.ncmat;temp=10C`.

This repository provides:

* **A website** where NCrystal runs directly in the browser (via WebAssembly),
  so that anyone can browse the standard data library, edit cfg-strings, and
  inspect the resulting materials interactively (cross sections, simulated
  scattering patterns, and more) without installing anything.
* **Validation of the standard data library**: definitions of validation
  plots, the measured data they compare with, and the scripts handling both.
  The plots are shown on the website.

The website is intended to replace the
[Data library](https://github.com/mctools/ncrystal/wiki/Data-library) page of
the NCrystal wiki.

The NCrystal code and the data files themselves are not kept here, but in the
[NCrystal repository](https://github.com/mctools/ncrystal). This repository
has no issue tracker or discussion forum of its own: all bug reports and
requests, also those concerning the website or this repository, go to the
[NCrystal issue tracker](https://github.com/mctools/ncrystal/issues), and
questions to the [NCrystal Q&A
forum](https://github.com/mctools/ncrystal/discussions/categories/q-a).

Contributing
------------

See [CONTRIBUTING.md](CONTRIBUTING.md) and
[CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md).

Licence and citation
--------------------

Everything in this repository is available under the Apache 2.0 licence (see
the [LICENSE](LICENSE) and [NOTICE](NOTICE) files), except for the data from
other sources in [3rdparty/](3rdparty/), which comes with its own
terms (see its `provenance.json` files). If you use NCrystal or its data library for your work, please cite the
references listed in the [NOTICE](NOTICE) file.
