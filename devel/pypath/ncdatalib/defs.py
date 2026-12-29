
################################################################################
##                                                                            ##
##  This file is part of NCrystal (see https://mctools.github.io/ncrystal/)   ##
##                                                                            ##
##  Copyright 2015-2026 NCrystal developers                                   ##
##                                                                            ##
##  Licensed under the Apache License, Version 2.0 (the "License");           ##
##  you may not use this file except in compliance with the License.          ##
##  You may obtain a copy of the License at                                   ##
##                                                                            ##
##      http://www.apache.org/licenses/LICENSE-2.0                            ##
##                                                                            ##
##  Unless required by applicable law or agreed to in writing, software       ##
##  distributed under the License is distributed on an "AS IS" BASIS,         ##
##  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.  ##
##  See the License for the specific language governing permissions and       ##
##  limitations under the License.                                            ##
##                                                                            ##
################################################################################

"""The validation plot definitions in the validation/ directory.

There is one TOML file per material, named like the NCrystal data file but
ending in .toml rather than .ncmat. See validation/README.md for the format.
"""

import collections.abc
import dataclasses
import math
import re
import tomllib

from . import exfor, literature
from .errors import DataError, no_more, within
from .paths import validation_dir

@dataclasses.dataclass( frozen = True )
class PlotKind:
    """The rules for a kind of plot."""
    # The quantities of the data shown (see literature.quantities):
    quantities : tuple
    # Whether the y-axis is logarithmic (as in kinds in
    # web/src/model/validationplot.ts):
    log_y : bool = False
    # Against the temperature: xmin and xmax are needed, as the range of the
    # curves:
    against_temperature : bool = False
    # Of each kind of atom, with data of one of them, its "element" (but not
    # with data of the quantities of all atoms together):
    per_atom : bool = False
    of_all_atoms : tuple = ()
    # Whether data can be per molecule or formula unit ("divide_by"):
    divisible : bool = False
    # Of thermodynamic quantities per atom, from measurements in J/(K mol),
    # with an electronic contribution gamma T:
    thermodynamic : bool = False
    # Whether there can be curves from densities of states ("from_vdos"):
    from_vdos : bool = False
    # Whether a plot can be without data:
    data_optional : bool = False
    # Data only (no curves of NCrystal, and so no "cfg"), with a legend entry
    # for each data set:
    data_only : bool = False
    # Along directions of the wave vector ("directions"):
    directions : bool = False
    # What tells apart the curves of a cfg-string: one for each value which
    # this has for the series (s) of the data sets (d):
    curve_key : collections.abc.Callable = lambda _d, _s : None

plot_kinds = {
    'total_xs' : PlotKind( ( 'total_xs', ), log_y = True, divisible = True ),
    'heat_capacity' : PlotKind( ( 'heat_capacity', ), log_y = True,
                                against_temperature = True, divisible = True,
                                thermodynamic = True, from_vdos = True ),
    'entropy' : PlotKind( ( 'entropy', ), log_y = True,
                          against_temperature = True, divisible = True,
                          thermodynamic = True, from_vdos = True ),
    'msd' : PlotKind( ( 'msd', 'debye_waller_b' ), against_temperature = True,
                      per_atom = True, from_vdos = True,
                      curve_key = lambda d, _s : d.element ),
    'vdos' : PlotKind( ( 'dos', 'gdos' ), per_atom = True,
                       of_all_atoms = ( 'gdos', ), data_optional = True,
                       curve_key = lambda d, s : ( d.element,
                                                   str( s.gdos ) ) ),
    'dispersion' : PlotKind( ( 'dispersion', 'sound_velocity' ),
                             data_only = True, directions = True ),
    'uij' : PlotKind( ( 'uij', ), against_temperature = True,
                      curve_key = lambda _d, s : ( s.site, str( s.position ),
                                                   s.component ) ),
}

def _kinds_with( rule ):
    # The names of the kinds of plots with a rule, for messages.
    return ', '.join( k for k, v in plot_kinds.items() if getattr( v, rule ) )

# The most curves and series of measured data shown by default in a plot,
# and the most a plot can raise it to (with "max_shown"):
default_max_shown = 6
highest_max_shown = 15

# The modules handling the sources of measured data in 3rdparty/, by the key
# used to refer to them:
sources = { 'exfor' : exfor, 'literature' : literature }

@dataclasses.dataclass
class DataRef:
    """Reference to a measured data set: the source (a key of sources) and
    the ID of the data set there."""
    source : str
    id : str
    divide_by : float = 1.0
    note : str = ''
    # Shown on request only: the whole data set, or its series at these
    # temperatures (K):
    extra : bool = False
    extra_temperatures : tuple = ()
    # The kind of atom which the data is of (in plots per_atom):
    element : str = ''
    # Heat capacities: the range (low, high) of the electronic coefficient
    # (J/(K^2 mol), as the data), where its contribution is subtracted, and
    # where it comes from, or why it is not given:
    gamma : tuple | None = None
    gamma_reference : str = ''
    gamma_reason : str = ''
    # Calculated values only: drawn as a line rather than as points (when
    # dense and without noise), and why:
    line : bool = False
    line_reason : str = ''
    # Calculated phonon dispersions: the cfg (an entry as in the cfg list of
    # a plot) or [[datafile]] (its "file" or "literature") whose phonon
    # spectra come from the same calculation:
    vdos_of_cfg : str | None = None
    vdos_of_datafile : str = ''
    # Calculated phonon dispersions with labels of branches: how their
    # match to the published labels was checked:
    branch_reason : str = ''

    def is_extra_temperature( self, temperature ):
        # Whether series at a temperature (K, or None) are shown on request.
        return temperature is not None and any(
            abs( t - temperature ) < 1 for t in self.extra_temperatures )

@dataclasses.dataclass
class VDOSPart:
    """A phonon density of states (literature data of quantity "dos" with
    one series) of the atoms of a kind ("element")."""
    id : str
    element : str

@dataclasses.dataclass
class FromVDOS:
    """Curves of a plot against the temperature made by NCrystal from
    measured or calculated densities of states (for heat capacities and
    entropies, one of each kind of atom of the material)."""
    parts : list
    extra : bool = False

@dataclasses.dataclass
class DataFileDef:
    """An NCrystal data file of the material, whose curves are shown as
    well: ours, in validation/datafiles/ ("file"), or from elsewhere, in
    literature data ("literature")."""
    label : str
    reason : str
    file : str = ''
    literature : str = ''
    extra : bool = False

@dataclasses.dataclass
class PlotDef:
    kind : str
    cfg : list
    data : list
    title : str = ''
    comment : str = ''
    xmin : float | None = None
    xmax : float | None = None
    ymin : float | None = None
    ymax : float | None = None
    # Shown on request only:
    extra_cfg : list = dataclasses.field( default_factory = list )
    # A higher limit than default_max_shown, and why:
    max_shown : int | None = None
    max_shown_reason : str = ''
    from_vdos : list = dataclasses.field( default_factory = list )
    # Why there is no data (only "vdos" plots can have none):
    no_data_reason : str = ''
    # Phonon dispersions: the directions of the wave vector, in the order
    # shown (a path), and the ends (reciprocal lattice units) of those with
    # sound velocities:
    directions : list = dataclasses.field( default_factory = list )
    direction_vectors : dict = dataclasses.field( default_factory = dict )

@dataclasses.dataclass
class MaterialDef:
    """The plots of a material (the name of an NCrystal data file)."""
    material : str
    plots : list
    datafiles : list = dataclasses.field( default_factory = list )
    # A short summary of the data file (its paragraphs), and the NCrystal
    # release it was written for:
    summary : list = dataclasses.field( default_factory = list )
    summary_ncrystal : str = ''

    def cfgstr( self, cfg ):
        # The full cfg-string of an entry in the cfg list of a plot: either
        # parameters for the material (which is taken from the standard data
        # library), or a complete cfg-string. Parameters are "name=value"
        # pairs, while a complete cfg-string starts with a data name, which
        # has no "=".
        if cfg and '=' not in cfg.partition(';')[0]:
            return cfg
        base = f'stdlib::{self.material}'
        return f'{base};{cfg}' if cfg else base

def _take( table, key, kind, default = None, *, required = False ):
    # Removes and returns an item of a table, checking its type.
    if key not in table:
        if required:
            raise DataError( f'missing "{key}"' )
        return default
    value = table.pop( key )
    if isinstance( value, bool ) != ( kind is bool ):
        raise DataError( f'invalid value of "{key}"' )
    if kind is float and isinstance( value, int ):
        value = float( value )
    if not isinstance( value, kind ) or ( kind is float
                                          and not math.isfinite( value ) ):
        raise DataError( f'invalid value of "{key}"' )
    return value

def _limits( table, axis, *, positive ):
    # The optional lower and upper limit of an axis.
    lo, hi = ( _take( table, axis + m, float ) for m in ( 'min', 'max' ) )
    if positive and not all( v is None or v > 0 for v in ( lo, hi ) ):
        raise DataError( f'"{axis}min" and "{axis}max" must be positive' )
    if None not in ( lo, hi ) and not lo < hi:
        raise DataError( f'"{axis}min" must be less than "{axis}max"' )
    return lo, hi

def _temperatures( table, key ):
    # An optional list of distinct temperatures (K).
    temps = _take( table, key, list, [] )
    if not all( isinstance( t, int | float ) and not isinstance( t, bool )
                and math.isfinite( t ) and t > 0 for t in temps ):
        raise DataError( f'invalid value of "{key}"' )
    if len( set( temps ) ) != len( temps ):
        raise DataError( f'repeated value in "{key}"' )
    return tuple( float( t ) for t in temps )

def _gamma( table ):
    g = _take( table, 'gamma', list )
    if g is None:
        return None
    if not ( len( g ) == 2 and all( isinstance( v, int | float )
                                    and not isinstance( v, bool )
                                    and math.isfinite( v ) for v in g )
             and 0 <= g[0] <= g[1] ):
        raise DataError( '"gamma" must be [low, high], with 0 <= low <= high' )
    return ( float( g[0] ), float( g[1] ) )

def _check_kind( kind, ref ):
    # The fields of a data set which only some kinds of plots have.
    rules = plot_kinds[kind]
    # (where it depends on the quantity, see sitedata.data_quantity)
    if rules.per_atom != bool( ref.element ) and not rules.of_all_atoms:
        raise DataError( '"element" is needed in plots of the kinds '
                         + _kinds_with( 'per_atom' ) + ', and only there' )
    if not rules.divisible and ref.divide_by != 1:
        raise DataError( f'"divide_by" in a plot of kind "{kind}"' )
    if rules.against_temperature and ref.extra_temperatures:
        raise DataError( '"extra_temperatures" in a plot against the'
                         ' temperature' )
    gamma = ( ref.gamma, ref.gamma_reference, ref.gamma_reason )
    if not rules.directions and ( ref.vdos_of_cfg is not None
                                  or ref.vdos_of_datafile
                                  or ref.branch_reason ):
        raise DataError( '"vdos_of_cfg", "vdos_of_datafile" and'
                         ' "branch_reason" are only for phonon dispersions' )
    if not rules.thermodynamic:
        if any( gamma ):
            raise DataError( '"gamma" and its fields are only for heat'
                             ' capacities and entropies' )
        return
    if ref.gamma is None and not ref.gamma_reason:
        raise DataError( 'without "gamma", "gamma_reason" must say why' )
    if ref.gamma not in ( None, ( 0.0, 0.0 ) ) and not (
            ref.gamma_reference or ref.gamma_reason ):
        raise DataError( '"gamma" needs "gamma_reference" or "gamma_reason"' )

def _dataref( table ):
    used = [ s for s in sources if s in table ]
    if len( used ) != 1:
        raise DataError( 'data needs exactly one of: '
                         + ', '.join( f'"{s}"' for s in sources ) )
    ref = DataRef( source = used[0],
                   id = _take( table, used[0], str, required = True ),
                   divide_by = _take( table, 'divide_by', float, 1.0 ),
                   note = _take( table, 'note', str, '' ),
                   extra = _take( table, 'extra', bool, False ),
                   extra_temperatures = _temperatures( table,
                                                       'extra_temperatures' ),
                   element = _take( table, 'element', str, '' ),
                   gamma = _gamma( table ),
                   gamma_reference = _take( table, 'gamma_reference', str, '' ),
                   gamma_reason = _take( table, 'gamma_reason', str, '' ),
                   line = _take( table, 'line', bool, False ),
                   line_reason = _take( table, 'line_reason', str, '' ),
                   vdos_of_cfg = _take( table, 'vdos_of_cfg', str ),
                   vdos_of_datafile = _take( table, 'vdos_of_datafile', str,
                                             '' ),
                   branch_reason = _take( table, 'branch_reason', str, '' ) )
    no_more( table, 'data' )
    if ref.line != bool( ref.line_reason ):
        raise DataError( '"line" and "line_reason" go together' )
    if ref.vdos_of_cfg is not None and ref.vdos_of_datafile:
        raise DataError( 'only one of "vdos_of_cfg" and "vdos_of_datafile"' )
    sources[ref.source].check_id( ref.id )
    if not ref.divide_by > 0:
        raise DataError( '"divide_by" must be positive' )
    return ref

def _from_vdos( table ):
    parts = _take( table, 'vdos', list, required = True )
    if not parts or not all( isinstance( d, dict ) for d in parts ):
        raise DataError( '"vdos" must be a list of tables' )
    def part( d ):
        v = VDOSPart( id = _take( d, 'literature', str, required = True ),
                      element = _take( d, 'element', str, required = True ) )
        no_more( d, 'vdos' )
        literature.check_id( v.id )
        return v
    f = FromVDOS( parts = [ part( dict( d ) ) for d in parts ],
                  extra = _take( table, 'extra', bool, False ) )
    no_more( table, 'from_vdos' )
    elements = [ p.element for p in f.parts ]
    if len( set( elements ) ) != len( elements ):
        raise DataError( 'repeated "element" in "vdos"' )
    return f

def _datafile( table ):
    d = DataFileDef( label = _take( table, 'label', str, required = True ),
                     reason = _take( table, 'reason', str, required = True ),
                     file = _take( table, 'file', str, '' ),
                     literature = _take( table, 'literature', str, '' ),
                     extra = _take( table, 'extra', bool, False ) )
    no_more( table, 'datafile' )
    if bool( d.file ) == bool( d.literature ):
        raise DataError( 'a data file needs exactly one of "file" and'
                         ' "literature"' )
    if d.file:
        if not re.fullmatch( r'[A-Za-z0-9_\-]+\.ncmat', d.file ):
            raise DataError( f'invalid name of a data file: "{d.file}" (only'
                             ' letters, digits, "_" and "-", and ".ncmat")' )
    else:
        literature.check_id( d.literature )
    return d

def _each( what, func, tables ):
    # The results of func for each table, numbered in messages.
    out = []
    for i, table in enumerate( tables, 1 ):
        with within( f'{what} {i}' ):
            out.append( func( table ) )
    return out

def _plotdef( table ):
    kind = _take( table, 'kind', str, required = True )
    if kind not in plot_kinds:
        raise DataError( f'unknown kind of plot: "{kind}"' )
    rules = plot_kinds[kind]
    xmin, xmax = _limits( table, 'x', positive = True )
    ymin, ymax = _limits( table, 'y', positive = rules.log_y )
    plot = PlotDef( kind = kind,
                    cfg = _take( table, 'cfg', list, [],
                                 required = not rules.data_only ),
                    data = _take( table, 'data', list, [] ),
                    title = _take( table, 'title', str, '' ),
                    comment = _take( table, 'comment', str, '' ),
                    xmin = xmin, xmax = xmax, ymin = ymin, ymax = ymax,
                    extra_cfg = _take( table, 'extra_cfg', list, [] ),
                    max_shown = _take( table, 'max_shown', int ),
                    max_shown_reason = _take( table, 'max_shown_reason',
                                              str, '' ),
                    from_vdos = _take( table, 'from_vdos', list, [] ),
                    no_data_reason = _take( table, 'no_data_reason', str, '' ),
                    directions = _take( table, 'directions', list, [] ),
                    direction_vectors = _take( table, 'direction_vectors', dict,
                                            {} ) )
    no_more( table, 'plot' )
    if plot.max_shown is not None and not ( default_max_shown < plot.max_shown
                                            <= highest_max_shown ):
        raise DataError( f'"max_shown" must be above {default_max_shown} and'
                         f' at most {highest_max_shown}' )
    if ( plot.max_shown is None ) != ( not plot.max_shown_reason ):
        raise DataError( '"max_shown" and "max_shown_reason" go together' )
    if rules.data_only:
        if plot.cfg or plot.extra_cfg or ( xmin, xmax ) != ( None, None ):
            raise DataError( f'"cfg", "extra_cfg", "xmin" and "xmax" in a'
                             f' plot of kind "{plot.kind}" (data only)' )
    elif not plot.cfg or not all( isinstance( c, str ) for c in plot.cfg ):
        raise DataError( '"cfg" must be a list of at least one text' )
    if rules.directions != bool( plot.directions ):
        raise DataError( '"directions" is needed in plots of phonon'
                         ' dispersions, and only there' )
    if not all( isinstance( d, str ) and d for d in plot.directions ):
        raise DataError( '"directions" must be a list of texts' )
    if len( set( plot.directions ) ) != len( plot.directions ):
        raise DataError( 'repeated entries in "directions"' )
    if 'Gamma' in plot.directions:
        raise DataError( '"Gamma" in "directions": energies at the zone'
                         ' centre are drawn at the start of the path' )
    for d, end in plot.direction_vectors.items():
        if d not in plot.directions:
            raise DataError( f'"direction_vectors" of "{d}", which is not in'
                             ' "directions"' )
        if not ( isinstance( end, list ) and len( end ) == 3
                 and all( isinstance( v, int | float )
                          and not isinstance( v, bool ) and math.isfinite( v )
                          for v in end ) and any( end ) ):
            raise DataError( f'"direction_vectors" of "{d}" must be three'
                             ' numbers, not all 0' )
    plot.direction_vectors = { d : [ float( v ) for v in end ]
                            for d, end in plot.direction_vectors.items() }
    if not all( isinstance( c, str ) for c in plot.extra_cfg ):
        raise DataError( '"extra_cfg" must be a list of texts' )
    cfgs = plot.cfg + plot.extra_cfg
    if len( set( cfgs ) ) != len( cfgs ):
        raise DataError( 'repeated entries in "cfg" and "extra_cfg"' )
    if not all( isinstance( d, dict ) for d in plot.data ):
        raise DataError( '"data" must be a list of tables' )
    if not plot.data and not rules.data_optional:
        raise DataError( 'a plot needs at least one [[plot.data]] table'
                         f' (only "{_kinds_with( "data_optional" )}" plots'
                         ' can have none)' )
    if bool( plot.data ) == bool( plot.no_data_reason ):
        raise DataError( 'a plot without [[plot.data]] needs'
                         ' "no_data_reason", and only then' )
    if rules.against_temperature and None in ( plot.xmin, plot.xmax ):
        raise DataError( '"xmin" and "xmax" (K) are needed: the range of'
                         ' temperatures' )
    def dataref( d ):
        ref = _dataref( d )
        _check_kind( kind, ref )
        return ref
    plot.data = _each( 'data', dataref, plot.data )
    ids = [ ( d.source, d.id ) for d in plot.data ]
    for i, ( _, dataid ) in enumerate( ids ):
        if ids[i] in ids[:i]:
            raise DataError( f'data {i+1}: "{dataid}" is already in the plot' )
    if not all( isinstance( f, dict ) for f in plot.from_vdos ):
        raise DataError( '"from_vdos" must be a list of tables' )
    plot.from_vdos = _each( 'from_vdos', _from_vdos, plot.from_vdos )
    if plot.from_vdos and not rules.from_vdos:
        raise DataError( '"from_vdos" is only for plots of the kinds '
                         + _kinds_with( 'from_vdos' ) )
    return plot

summary_max_chars = 1000
summary_max_paragraphs = 2

def _summary( table ):
    # The paragraphs of the summary (lines joined, blank lines between
    # paragraphs), and the NCrystal release it was written for.
    text = _take( table, 'summary', str, '' ).strip()
    version = _take( table, 'summary_ncrystal', str, '' )
    if not text:
        if version:
            raise DataError( '"summary_ncrystal" without "summary"' )
        return [], ''
    if not re.fullmatch( r'\d+\.\d+\.\d+', version ):
        raise DataError( '"summary" needs "summary_ncrystal", the NCrystal'
                         ' release it was written for (e.g. "4.4.7")' )
    paragraphs = [ ' '.join( p.split() )
                   for p in re.split( r'\n\s*\n', text ) ]
    if len( paragraphs ) > summary_max_paragraphs:
        raise DataError( f'"summary" has more than {summary_max_paragraphs}'
                         ' paragraphs' )
    if sum( map( len, paragraphs ) ) > summary_max_chars:
        raise DataError( f'"summary" is longer than {summary_max_chars}'
                         ' characters' )
    return paragraphs, version

def load_file( path ):
    """Loads the definitions of one material. Raises DataError if invalid."""
    try:
        table = tomllib.loads( path.read_text( encoding = 'utf-8' ) )
        plots = _take( table, 'plot', list, required = True )
        datafiles = _take( table, 'datafile', list, [] )
        summary, summary_ncrystal = _summary( table )
        no_more( table, 'file' )
        if not plots or not all( isinstance( p, dict ) for p in plots ):
            raise DataError( 'at least one [[plot]] table is needed' )
        if not all( isinstance( d, dict ) for d in datafiles ):
            raise DataError( '"datafile" must be a list of tables' )
        m = MaterialDef( material = path.stem + '.ncmat',
                         plots = _each( 'plot', _plotdef, plots ),
                         datafiles = _each( 'datafile', _datafile,
                                            datafiles ),
                         summary = summary,
                         summary_ncrystal = summary_ncrystal )
        names = [ d.file or d.literature for d in m.datafiles ]
        if len( set( names ) ) != len( names ):
            raise DataError( 'repeated [[datafile]]' )
        for i, p in enumerate( m.plots, 1 ):
            for j, d in enumerate( p.data, 1 ):
                if d.vdos_of_datafile and d.vdos_of_datafile not in names:
                    raise DataError( f'plot {i}: data {j}: "vdos_of_datafile":'
                                     f' no [[datafile]]'
                                     f' "{d.vdos_of_datafile}"' )
        return m
    except ( DataError, UnicodeDecodeError,
             tomllib.TOMLDecodeError ) as e:
        raise DataError( f'{path.name}: {e}' ) from e

def files():
    """The files with definitions, sorted by name."""
    return sorted( validation_dir.glob('*.toml') )

def load_all():
    """The definitions of all materials, sorted by name."""
    return [ load_file( f ) for f in files() ]

def data_ids( matdefs, source ):
    """IDs of all data sets of a source which are referred to."""
    ids = { d.id for m in matdefs for p in m.plots
            for d in p.data if d.source == source }
    if source == 'literature':
        ids |= { v.id for m in matdefs for p in m.plots
                 for f in p.from_vdos for v in f.parts }
        ids |= { d.literature for m in matdefs for d in m.datafiles
                 if d.literature }
    return sorted( ids )

def datafile_names( matdefs ):
    """Names of the files in validation/datafiles/ which are referred
    to."""
    return sorted( { d.file for m in matdefs for d in m.datafiles
                     if d.file } )
