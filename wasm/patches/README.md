# Patches for NCrystal

Changes to NCrystal which are not in NCrystal yet. `build.py` applies them
to the NCrystal sources it fetches. Most are needed by the website. The rest
mend faults in NCrystal found while working on it, and are kept here until
they are adopted (`dynamic-plugin-tests.patch`).

Each patch is meant to be adopted in the NCrystal repository, and starts with
a description for that purpose. Remove a patch here once the NCrystal sources
named in `ncrystal.toml` include it.

To build from a local NCrystal source directory (`build.py --src`), apply
the patches there first with `git apply`.
