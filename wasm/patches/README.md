# Patches for NCrystal

Changes to NCrystal which are not in NCrystal yet. `build.py` applies them,
in the order of their names, to the NCrystal sources it fetches. The names
start with spaced-out numbers (`000100-`, `000200-`, ...) giving that order,
so a patch can be put between two others.

Each patch is meant to be adopted in the NCrystal repository, and starts with
a description for that purpose. Once the NCrystal sources named in
`ncrystal.toml` include a patch, it no longer applies and the build fails:
remove it here then.

To build from a local NCrystal source directory (`build.py --src`), apply
the patches there first with `git apply`.
