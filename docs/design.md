# Design decisions

Short record of what has been decided, and why. Details live in the code.

## NCrystal in the browser

- NCrystal is compiled to plain WebAssembly with Emscripten, and called from
  TypeScript through its C API: the JSON queries, and the few functions
  around them (errors, and arrays and texts passed in and out). No C code
  of our own besides switching plugins on and serving their data files. No Python in the browser: the module is small (about 2.5 MB compressed, standard data
  library and plugin code included) and starts in milliseconds.
- A custom build also allows extra code to be compiled in, such as plugins.
- `engine/ncquery.ts` is a small layer over the JSON queries which knows
  nothing of the queries themselves: items of any characters and arrays in
  (with `ncrystal_query`), large arrays out (as placeholders, with no limit on
  size), errors as exceptions, and query handles
  (`["createhandle",...]`), which are released together when an engine call
  is done, also when it fails. NCrystal keeps an object as long as a handle
  refers to it, so a tested count of handles before and after each engine
  call shows that nothing is left over.
- Changes which the website needs in NCrystal itself are kept as patches in
  `wasm/patches/`, which the build applies to the NCrystal sources. Each is
  written for adoption in NCrystal, and is removed here once it is there.
- The build has no threads, so NCrystal runs in Web Workers, keeping the page
  responsive.
- A worker handles one request at a time. Requests wait in a queue on the
  page side, where those which are no longer needed (e.g. for a material
  the user has left) are cancelled, so that they do not delay new ones.
  Requests which take no time (e.g. checking a cfg-string) go to the front
  of the queue.
- Setting up the physics of a material can take long (some plugins take
  many seconds), and a request which has started can not be stopped. So
  cross sections and sampled scatterings, which need it, have a worker of
  their own, and the other requests (properties, data files, kernel
  tables) are answered meanwhile. Views show what they have at once, and a
  plot which is still being calculated says so in its place. The total
  cross section comes before its parts, each of which is a material of its
  own to NCrystal.
- The website builds against the tip of a branch of NCrystal
  (`wasm/ncrystal.toml`; repository and branch are parameters of the
  build, see [ncrystal_wishlist.md](ncrystal_wishlist.md)). The JSON
  queries can change there, which the tests here catch.

## Website code

- TypeScript, in three layers which only depend downwards:
  1. *Engine*: the worker and a typed API to NCrystal. No user interface.
  2. *Model*: what to show, as plain data (e.g. a plot is a list of curves
     and points with axis settings). No user interface library, no plot
     library.
  3. *View*: GUI components, and one adapter turning a plot description
     into calls to the plot library.
- The GUI framework and the plot library are thus only used in the view
  layer, and can be replaced without touching the rest.
- Static data files (the validation data, and the files written at build
  time) are loaded by a small `data` module, between the engine and the
  model (`src/layers.test.ts` checks the order).
- Colours are CSS variables with values for light and dark pages. The page
  follows the system unless the reader chooses, which is only remembered
  while the browser tab is open: a choice kept for good would outlive the
  reason for it, and hide that the page can follow the system. Plots and
  drawings are told which applies, and are drawn again when it changes.
  The colours of curves are taken in a fixed order, in which neighbours
  can also be told apart with impaired colour vision.

## Materials

- A material is always identified by its cfg-string, which is also what the
  address of the page holds. The list of data files and the forms for
  composed materials (`gasmix::`, `solid::`, `freegas::`) are just ways of
  writing one.
- Cfg-strings for data files of the library carry the `stdlib::` prefix,
  so that they mean the same when copied to a place where other files have
  the same names. Cfg-strings without it are accepted as well.
- Composing a cfg-string from a form is done in the model layer, and
  tested against NCrystal. The forms catch the usual mistakes with a clear
  message (e.g. dry air mixed with other gases, which NCrystal does not
  allow), and NCrystal then sets the material up before it can be shown,
  so that no form gives a cfg-string which NCrystal rejects.
- Curves of several cfg-strings are compared by keeping cfg-strings while
  moving on to others (as with several cfg-strings given to `nctool`). The
  plot then shows the total cross section (or, with absorption left out,
  the scattering one) for each of them, named by how the cfg-strings differ
  (in the parts of their standard forms). Each curve is shown as soon as it
  is ready, and those still being calculated are marked. Curves can be
  hidden for a while (each keeps its colour). Those kept are part of the
  address of the page (not which are hidden).
- Cross sections are plotted against energy on logarithmic axes (at first,
  as in most data and codes of neutron physics), or against wavelength on
  linear ones. A row of small controls right under the plot chooses
  between the two, other scales ("log x", "log y") and ranges, with fields
  so that they can be set exactly and also with a keyboard. The fields
  show the ranges shown, also after zooming. "Reset" undoes all of these
  choices and the zooming. The choices, and what is plotted against, are
  part of the address; the zooming is not, as it would redraw the plot and
  lose the steps back. Changing what is plotted against resets the axes.
- Other plots (not small ones, nor those with colours behind the curves)
  have "log x" and "log y" under them, kept for later plots in the same
  place and undone by "Reset".
- Single crystals have no single cross section at a given energy, so for them
  the cross section view has a rocking curve instead: against the angle of
  incidence on lattice planes to be chosen (at first those which the
  cfg-string puts along `dir1`), around the Bragg angle for one wavelength.
  For it the crystal is turned so that these planes face the z-axis, by
  setting `dir1`, `dir2` and `dirtol` after the rest of the cfg-string, so
  the orientation given there is not used. How the crystal is turned about
  the normal of the planes only matters for diffraction by other planes.
- The search of the list is a single field. Its words are looked for in
  the names of the data files, their descriptions, the first line of their
  notes, and the rest of the notes, in that order of rank. The notes give
  other names of the materials ("also known as ..."), so those are found
  without a list of our own. A match in the notes is shown with its line.
  What NCrystal finds on loading the files is asked for by conditions
  typed as key:value: is:crystal (crystalline, as NCrystal tells),
  is:amorphous, is:solid, is:liquid, is:gas, is:multiphase, is:element,
  system:cubic, sg:225 and has:B (an element or isotope, by symbol or
  name), as in "is:crystal has:B". Plain words stay text, as a condition
  word such as "crystal" is also part of other words ("NCrystal"). Unknown
  conditions are pointed out with what is known. A few conditions are
  offered, and a click adds one to the search, so that the syntax need not
  be learnt first. The list also holds the data files of all plugins
  (after those of the library, and counted apart), whether the plugins are
  in use or not: choosing one puts its plugin to use. It shows the same
  with or without a search.
- What NCrystal finds on loading the data files (of the library and of all
  plugins) comes from its browse query (as `ncrystal browse` uses it),
  written at build time to an index (`web/scripts/searchindex.ts`), as
  loading all of them in the browser would take too long. The user's own
  files are not searched.
- Searches for gases (or finding any), for non-crystalline solids, and
  those finding nothing, offer the forms composing materials as entries
  before what they find: gas mixtures are much used, but are not data files
  which could be listed.
- Cfg-strings are never taken apart here: NCrystal tokenises them, as
  written and without loading data (`["matcfg","tokenise",...]`), or
  decodes them (`["matcfg","decode",...]`). Cfg-strings are only written
  here, from those parts. Whether two are the same material is whether
  NCrystal makes the same material object for both (same `uid`).
- The parameter panel takes the list of parameters and their documentation
  from NCrystal, and the values set from the tokens of the cfg-string. A
  change sets the parameter to the value as typed, the others stay as
  written, and NCrystal checks the result. A cfg-string setting "pseudo"
  parameters (e.g. `bragg`, setting `coh_elas`) is edited in the form
  NCrystal normalises it to, as only NCrystal knows what they set. The
  exception is `lux`, chosen from its levels next to `temp`: it is kept as
  written, and what is shown for it is what NCrystal decodes `elaslux`,
  `vdoslux` and `knllux` to (their values as text when they differ). Only
  how they are shown is the
  website's: groups by what the parameters are for (expert ones last and
  closed, those of CIF files only for those), a note after some names, a
  text for some defaults, and a box to switch `inelas` off and on (`arrangeParams` in `model/cfgparams.ts`). New
  parameters go in "Other", so the panel still follows NCrystal as they
  change. Properties of the parameters in NCrystal would make this list
  unneeded (see [ncrystal_wishlist.md](ncrystal_wishlist.md)).
- What is shown for a material is split into views (overview, cross
  sections, validation, composition, structure, dynamics, simulation, data
  file, loaded objects), of which one is shown at a time. The view is part of the address
  of the page, like the cfg-string. Only the view shown is calculated.
- The overview comes first, laid out like a landing page: the main facts as
  tiles, the shares of the atoms as a bar in the colours of the unit cell,
  and cards which lead to the other views with a line of what each holds,
  beside a preview of the unit cell and a small plot of the cross sections
  (without a legend: pointing at a curve names it, and the cross section
  view has the legend). All of the small plot is a link to that view, so
  it can not be zoomed. The cards are plain links
  to addresses, so they also open in a new tab. Nothing moves by itself.
  Old addresses with the view `info` show the composition.
- On arrival no material is shown: the page introduces itself, tells how
  to use it, and offers a few examples to start from. The title of the
  page (logo included) leads back there. The address only holds what
  differs from that, so it stays plain until something is chosen.
- The composition, structure and dynamics views show the properties of the
  material as tables and plots, since the text printed by NCrystal (`nctool --dump`) is written for
  those who know NCrystal. That text is still available below them, with
  as much detail as is asked for (the verbosity of the dump), in the view
  of loaded objects. That view also shows the Scatter and Absorption
  objects as trees of processes, from the JSON which NCrystal gives of
  any process (`ncrystal_dbg_process`), so it works the same for plugins. The comments of the data file are shown as
  they are: they name the sources of the data.
- The properties come from the Info queries on a query handle
  (`["infohandle",ID,KEY,...]`), and those of each phase of a material
  from a handle of its own (`"phasehandle"`). Only the lattice planes with
  the largest spacings are asked for, as some materials have tens of
  thousands of them.
- The unit cell is drawn by code of our own on a plain canvas: spheres and
  lines sorted by depth are all it takes, which is not worth a 3D library.
  What to draw and where is worked out in the model layer, with or without
  perspective, and without the kinds of atoms which the user hides. The
  positions of all atoms come from existing queries of NCrystal: one
  position per set of symmetry-related ones (`"sites"`), which
  `["sgsym","positions",...]` expands. Colours only tell the kinds of atoms
  of a material apart, as a table of conventional colours of the elements
  would have to be taken from elsewhere. Sizes are half the covalent radii
  of the elements (less where spheres would come too close), which are
  taken from Wikidata since its data is free of rights (CC0).
- A lattice plane chosen in the list of planes is drawn in the cell, where
  it cuts the cell near its middle, in a see-through grey which no kind of
  atom has. A plane cuts space in two, so what is behind it is drawn before
  it and the rest after it, which keeps the sorting by depth exact enough.
- Atoms on the boundary of the cell are drawn as their parts inside it
  (halves, quarters, eighths), so that what is drawn adds up to the contents
  of the cell. Such a part is drawn pixel by pixel, by following the line
  of sight through the sphere and the planes cutting it, which is exact
  for any cell angles. Whole spheres are drawn from pictures made the same
  way once.
- Scattering kernels, the planes of a family, cross sections, sampled
  scatterings and the text of data files also come from JSON queries, with
  large arrays out as placeholders (`ncrystal_fill_jsonarray`).
- A kernel is shown as colours behind the plot area, with the kinematic
  limits for a few neutron energies. The plot library used has no such plots in the edition
  bundled, so the plot description has a "field" which the plot adapter
  draws as a picture, for the part of the plot in view and again when
  that changes. Each pixel shows the nearest point of the table, without
  interpolation, so that the table is seen as it is.
- The values of a kernel span tens of powers of ten, with a few far above
  the rest (the narrow peak of liquids at small energy transfers), so no
  single scale of colours suits all of them. The default is logarithmic
  over ten powers of ten; three powers of ten pick out the sharp lines of
  excitations, thirty the faint outskirts. Linear colours, and colours
  giving each the same number of table points, can be chosen too. Scales
  are fitted to the part shown at first and end above the bulk of the
  values rather than at the largest. The colours run through many hues,
  from close to the colour of the page to far from it, since steps in hue
  are told apart more easily than steps in lightness alone. Curves on top
  are outlined in the colour of the page, so that they show on any colour.
- Tables often extend far beyond the kinematic limits for the neutron
  energies of interest, so the plot first shows the part within the
  kinematic limit for the highest energy given, and
  the whole table on request. For cold materials the energies offered at
  first are multiples of kT rather than fixed values. Of that part, only
  where the values get a colour is shown at first (with a margin of a point
  of the table), as some tables are mostly too small to be seen, e.g. water
  far above β = 10. One checkbox shows the whole table instead.
- Some data files hold `@CUSTOM_` sections for a plugin, whose physics
  may differ from NCrystal's kernel made from `@DYNINFO` (the dispersion
  of superfluid helium is one). The kernel view says so, rather than let
  the plot pass for what the plugin computes.
- Plugins can bring physics of their own, which NCrystal's kernel tables
  do not show, and the website must not rely on what is inside plugins.
  So the Simulation view also shows single scatterings sampled by NCrystal
  with whatever physics is in use, which works the same for any plugin.
  They are with the simulations rather than the tables, as they are
  sampled, not tabulated. It samples one neutron energy at a
  time: several energies together mix regions of very different counts,
  which looked like steps in the kernel at their kinematic limits, and
  left unclear which curve belonged to which sampling. At a neutron energy
  E, scatterings fall in (α,β) with a density proportional to σS(α,β), by
  the factor kT/(4Eσ(E)), so the counts give σS(α,β) on the same scale as
  the tables. Where cells have few counts (one count where a tenth is
  expected shows ten times the true value), each cell pools the counts of
  the smallest square of cells around it which holds at least 25, up to 6
  cells to each side; this blurs only where counts are few. The same
  scatterings also give distributions of E′ − E and of cos θ, as cross
  sections per unit of them. Elastic scatterings (E′ = E) are left out of
  the counts unless asked for, rather than set up a second material with
  `elas=0`, which plugins can be slow to do. They all fall on β = 0, too
  narrow to be seen in a kernel, so they can be smeared over a few cells
  (and are not pooled). The counts are binned anew over the part shown
  whenever the plot is zoomed (a field can have a `regrid` for this). At
  first, the plot leaves out the sparse tails (the last 0.1% of the sum of
  the values), which for heavy atoms are most of the part within the
  kinematic limit.
- A plot drawn anew with other values but the same axes (e.g. other
  colours, or elastic scattering shown) keeps the zoom: plots say when
  with a key (`keepZoom`).
- Plots have a frame all round the axes with ticks inside, as usual in
  physics, and a faint tint inside, which sets them apart from the page
  and shows where a field has no value. A plot not yet calculated is an
  empty frame of the same size, so that nothing moves when it comes.
- Plots remember their zooms, and a button steps back one zoom at a time,
  since Plotly itself only offers a reset to the start.
- Data files are shown in full with their section headings and comments
  marked. They are fetched when asked for, and long ones are cut off at
  first, as some hold kernels of several megabytes.
- Users can add data files of their own, which are registered with
  NCrystal as in-memory files and then used by name like any other. They
  never leave the browser: the page has no server to send them to. They are
  kept in the storage of the browser, so that addresses of the page naming
  them still work the next time. All workers running NCrystal get them,
  also those started later. Files are taken if NCrystal or a plugin reads
  their file extension, and keep their names (apart from characters with a
  meaning in cfg-strings): NCMAT data in a file named otherwise (e.g.
  `.txt`) is turned down rather than renamed. The file extensions come from
  NCrystal itself, also for each plugin (`scripts/fileextensions.ts` at
  build time), rather than a list here. A file with a file extension which
  only a plugin not in use reads is handled like a cfg-string using the data
  files of a plugin not in use.
- The plugins in the plugin database of NCrystal
  (`devel/plugin_database.yml` in its sources) can be put to use, each
  with a tick box. That list is the curation: nothing here adds to it.
  The build fetches the latest sources of each plugin (or the `gitref` of
  its entry) and notes the commit in `buildinfo.json`, so the page can tell
  and link what it runs.
- NCrystal loads plugins as shared libraries, which a WebAssembly module
  of this kind can not do. Instead the code of all plugins is compiled
  into the one module as static plugins, and a plugin is registered
  through `loadBuiltinPlugin` when it is put to use (`ncweb_plugins.cc`).
  NCrystal has the static kind (`NCPLUGIN_STATIC`) for this: the usual
  kind has three C functions of the same names in all plugins, so two do
  not fit in one module.
- Plugins are made by others and change without notice, so nothing about
  them may break the build or the website. Each is compiled as a target of
  its own, the module is linked with as many as will link together, and
  the module is then run (with node) to see that they can all be switched
  on with NCrystal still working for an ordinary material, and that each
  passes the test functions which it comes with. A plugin must not bring
  JavaScript, which would run in the browsers of all users. Emscripten takes
  it from object files (`EM_JS`, `EM_ASM`, ...), also for functions which are
  never called, so a plugin is left out if its compiled code has any. It is
  also left out if the JavaScript of the module linked with it differs from
  that of the module without plugins (but for short names, order and the
  amount of static data), whatever the reason. The time for all plugins
  together is limited (`_time_in_total` in `build.py`), so that slow ones do
  not use up that of the CI job. The module must first work without plugins,
  else the build stops. A plugin which fails at
  any of this, which can not be fetched, or whose entry in the database
  makes no sense, is left out with a note of why, shown on the website and
  as a warning of the build.
- The website publishes the code and data files of plugins, so a plugin
  is only taken if its licence is on a short list: Apache 2.0. The list is
  only extended after discussion. `build.py` compares the texts (without copyright
  statements, which differ between plugins), and leaves out a plugin with
  any other, or with another than the SPDX id in its entry
  (`spdx_license`).
- Bad plugins are to be caught in the plugin database of NCrystal, not on
  the website, which only leaves them out. `build.py --strict` fails with
  one line for each plugin left out, and checks more closely: each entry
  must give an SPDX id, own tests must pass within 30 s, the compiled code
  must call none of the functions in `_forbidden_calls` of `build.py`
  (files not read through NCrystal, other programs, the network, loading
  libraries, system calls), semgrep must find nothing, in any file, of what
  `wasm/plugins_semgrep.yml` forbids (JavaScript, inline assembly,
  downloads in CMake). NCrystal's `plugindb.yml` runs it through
  `devel/bin/ncrystal-ci --plugins`.
- Every build (not only with `--strict`) checks each data file of each
  plugin, as `ncrystal-pluginmanager --test` does: it must load, with an
  absorption process and scattering components which add up to the total
  (NCrystal's `["util","scatcomps","check",...]` query), at `lux=1` to save
  time. The time
  allowed for the tests of a plugin (60 s, or 30 s with `--strict`) grows by
  10 s per data file.
- NCrystal's own CI tests the website with its sources by checking out
  this repository and running `devel/bin/ncrystal-ci` (only the example
  plugins of NCrystal, so that it does not depend on others). Everything
  else is decided here, so that NCrystal's CI never needs to change. The
  patches in `wasm/patches/` which the sources do not have yet are applied
  first. It installs nothing: the dependencies are in
  `devel/reqs/requirements_ci.txt`, `web/package-lock.json`,
  `web/.nvmrc` and `wasm/ncrystal.toml` (Emscripten).
- A plugin can need other plugins (`depends_on_plugins` in the database). They are switched on with it, and switching a plugin off also
  switches off those which need it. A plugin needing one which is left
  out is left out too. The search index reads each plugin in a module of its own, with
  only the plugins it needs, so one plugin can not change what is told of
  the files of another.
- NCrystal can not take a plugin out again. So when the plugins in use
  change, all workers start anew with the plugins wanted, and what was
  asked of them and not yet answered is asked again. The views need not
  know.
- The data files of plugins (also plugins with code have them) are not in
  the module, since some are tens of megabytes: they are files of the
  website, fetched one at a time when NCrystal asks for them. NCrystal can
  not wait for an answer in the way browsers usually give one, so the
  worker fetches them with a request which holds it up until the answer
  is there, which is allowed and harmless in a worker. NCrystal sees them
  under their usual names (`plugins::<plugin>/<file>`), so cfg-strings
  with them also work elsewhere: a small factory of our own takes the
  place of the one in NCrystal, which looks in directories on disk. They
  are listed under each plugin in use in the list of plugins, from what
  the build noted of them, without fetching them.
- Putting a plugin to use does not change the material shown, but it is
  calculated again, as plugins can change the physics of any material.
- The plugins in use are part of the address of the page, as a cfg-string
  can depend on them.
- Materials of several phases are put together from cfg-strings, not in a
  form of their own: each phase can need any part of the page (a library
  file, a composed material, a file of the user's own, parameters), so
  "Add as a phase" takes the cfg-string shown, and a panel above the views
  lists the phases with their volume fractions. Phases start with a
  fraction of 0, which leaves them out, so that more can be listed than
  are used at a time. Fractions can also be given by mass: NCrystal takes
  them by volume, so they are converted with the densities of the phases,
  as NCrystal gives them. Its result is checked as typed for what can be
  seen without NCrystal (fractions adding up to 1), and by NCrystal once
  shown. Parameters for the material as a whole (following the phases in
  the cfg-string) have a field of their own. The phases are kept in the address of the
  page, like the curves kept for comparison.
- A recipes page (`#view=recipes`, reached from the examples of the
  landing page) lists cfg-strings for what users often need, grouped by
  purpose (gases for detectors, steel, plastics, absorbers, single
  crystals, ...), in the spirit of the material cookbook of dgcode. They
  are plain data in the model layer, and each is loaded in NCrystal by the
  tests. It has no landing card, so that the landing page still fits a
  laptop screen.
- The cards of the landing page have small pictures, made at build time
  with NCrystal in Node (`web/scripts/thumbnails.ts`), mostly from the
  same plot descriptions as the views, and drawn as SVG in the colours of
  the page: the landing page then shows them at once, without NCrystal or
  Plotly. They differ from card to card (the elements of the library, a
  unit cell, a gas next to an amorphous solid, plots), so that they tell
  the cards apart. The phases panel has one too, of grains of two
  crystals.

## Simulations

- MiniMC simulations are run through the `mmc` JSON query, with the
  scenario strings of NCrystal (as for `ncrystal_minimc`) rather than forms of
  our own, so that what is learned here also works elsewhere.
- A simulation starts with the scenario chosen for the material the first
  time the Simulation view is shown for it, so that something is shown at
  once; after that only when asked for, since it can take long (seconds
  for most samples, much more for thick ones rich in hydrogen). It runs in a
  worker of its own, so the rest of the page keeps working, and stopping it
  is done by shutting that worker down.
- All quantities are counted in each simulation, as that costs no extra
  time: changing the quantity shown needs no new simulation.

## Validation data

- Per-material validation plots are defined in hand-edited TOML files
  (which data sets, which cfg-strings, plot settings, and what is shown
  only on request, chosen by hand for each plot). The NCrystal curves of
  the plots are computed at build time, as they can not change: on a grid
  with points just below and above the first 50 Bragg edges, keeping only
  the points needed for lines within 0.1% on logarithmic axes. Only the
  curve of the cfg-string shown on the page is computed in the browser.
- External data (EXFOR, COD, ...) is cached in `3rdparty/<source>/`, written
  by a fetch script. A scheduled CI job checks that the cache is still in
  sync with upstream, so upstream changes are noticed.
- The cache holds the upstream data unchanged (only the parts needed).
  Conversion of units and layout happens when the data files of the website
  are written at build time, so it can be improved without downloading
  anything again. That conversion is strict: data with columns, units or
  reaction codes it does not know is an error, rather than being shown
  wrongly. Values which are not measured (e.g. calculated or evaluated
  ones) are marked as such.
- Files in `3rdparty/` are written atomically, and only after the data has
  been downloaded and checked, so a failure leaves them as they were. The
  data files of the website are only written where their contents change,
  so that the build sees from their times of modification what changed.
- The tooling is plain Python using only the standard library, so it runs
  anywhere without installation.
- Each source of data is a Python module with the same few functions
  (IDs, loading, conversion to series, description of the origin), so
  further sources can be added without changes elsewhere.
- Measurements which are not in a data library are kept in hand-edited
  files in `3rdparty/literature/`, each stating its publication, how the
  values were obtained, and their terms.
- The Apache 2.0 licence of this repository does not cover `3rdparty/`.
  Provenance is kept as data, not prose: a `provenance.json` per folder (in
  each file for `literature/`) with a fixed set of fields, and only the files
  listed in `provenance.py` are allowed. Anything else fails the checks, so
  nothing ends up there unnoticed. Notes for developers go under
  `internal_note`, never shown on the website.
- Data from others is only kept under terms from the short list in
  `terms.py`: licences (with the address at which the licence is stated),
  numerical values from a publication which is cited (factual values, not
  figures or text), or values given for use here by one of their authors
  (personal communication, which can also be noted besides a licence).
  Anything else fails the checks. A licence is only added after checking
  that it allows what is done here.
- The references of EXFOR entries are written out with the names of
  journals and conferences from the EXFOR dictionary (MIT licence), of which
  only the codes used are kept in `3rdparty/exfordict/`.
- Each validation plot links to a page with where its data come from,
  their publications and their terms, which starts with the terms of their
  use (no claim of ownership, not covered by the Apache 2.0 licence, no
  warranty, removal requests in the NCrystal forum; no email address).
- Start with the per-material comparisons with measured cross sections.
  More kinds of validation plots are to follow, so nothing may assume there
  is only one kind.

## Deployment and tests

- A GitHub Actions workflow builds the site from `main` and publishes it
  on GitHub Pages. Nothing generated is committed.
- Each publication replaces all files, whose names change with each build,
  so a page loaded before it can no longer load its worker or code. The
  build writes `version.json` with an id of its own (not the commit: a
  scheduled build of the same commit fetches NCrystal and the plugins
  anew), and when loading fails the page compares that with its own and,
  if they differ, reloads itself
  (once per build, so that it can never loop). Keeping the files of earlier
  builds would need the deployment to merge them in, and grow the site.
- Tests: unit tests next to the TypeScript sources, browser tests of the
  built site in `web/e2e/`, and tests of the Python tooling in `tests/`.
- `ncdatalibtool check` runs all checks of the repository which need no
  network, after `ncdevtool check` of NCrystal: the validation data,
  licence banners (identical to those of NCrystal), text format (UTF-8,
  no tabs or trailing spaces) and file sizes, work-in-progress markers,
  that JSON and TOML files parse, ruff and biome. CI runs all but the
  check for work-in-progress markers.
