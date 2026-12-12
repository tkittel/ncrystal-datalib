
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

import dataclasses
import math
import tomllib

from . import exfor, literature
from .errors import DataError, no_more
from .paths import validation_dir

plot_kinds = ( 'total_xs', )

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

    def is_extra_temperature( self, temperature ):
        # Whether series at a temperature (K, or None) are shown on request.
        return temperature is not None and any(
            abs( t - temperature ) < 1 for t in self.extra_temperatures )

@dataclasses.dataclass
class PlotDef:
    kind : str
    cfg : list
    data : list
    comment : str = ''
    xmin : float | None = None
    xmax : float | None = None
    ymin : float | None = None
    ymax : float | None = None
    # Shown on request only: the whole plot, and the curves of extra_cfg.
    extra : bool = False
    extra_cfg : list = dataclasses.field( default_factory = list )

@dataclasses.dataclass
class MaterialDef:
    """The plots of a material (the name of an NCrystal data file)."""
    material : str
    plots : list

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

def _limits( table, axis ):
    # The optional lower and upper limit of an axis (logarithmic).
    lo, hi = ( _take( table, axis + m, float ) for m in ( 'min', 'max' ) )
    if not all( v is None or v > 0 for v in ( lo, hi ) ):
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
                                                       'extra_temperatures' ) )
    no_more( table, 'data' )
    sources[ref.source].check_id( ref.id )
    if not ref.divide_by > 0:
        raise DataError( '"divide_by" must be positive' )
    return ref

def _plotdef( table ):
    xmin, xmax = _limits( table, 'x' )
    ymin, ymax = _limits( table, 'y' )
    plot = PlotDef( kind = _take( table, 'kind', str, required = True ),
                    cfg = _take( table, 'cfg', list, required = True ),
                    data = _take( table, 'data', list, required = True ),
                    comment = _take( table, 'comment', str, '' ),
                    xmin = xmin, xmax = xmax, ymin = ymin, ymax = ymax,
                    extra = _take( table, 'extra', bool, False ),
                    extra_cfg = _take( table, 'extra_cfg', list, [] ) )
    no_more( table, 'plot' )
    if plot.kind not in plot_kinds:
        raise DataError( f'unknown kind of plot: "{plot.kind}"' )
    if not plot.cfg or not all( isinstance( c, str ) for c in plot.cfg ):
        raise DataError( '"cfg" must be a list of at least one text' )
    if not all( isinstance( c, str ) for c in plot.extra_cfg ):
        raise DataError( '"extra_cfg" must be a list of texts' )
    cfgs = plot.cfg + plot.extra_cfg
    if len( set( cfgs ) ) != len( cfgs ):
        raise DataError( 'repeated entries in "cfg" and "extra_cfg"' )
    if not plot.data or not all( isinstance( d, dict ) for d in plot.data ):
        raise DataError( 'a plot needs at least one [[plot.data]] table' )
    plot.data = [ _dataref( d ) for d in plot.data ]
    return plot

def load_file( path ):
    """Loads the definitions of one material. Raises DataError if invalid."""
    try:
        table = tomllib.loads( path.read_text() )
        plots = _take( table, 'plot', list, required = True )
        no_more( table, 'file' )
        if not plots or not all( isinstance( p, dict ) for p in plots ):
            raise DataError( 'at least one [[plot]] table is needed' )
        return MaterialDef( material = path.stem + '.ncmat',
                            plots = [ _plotdef( p ) for p in plots ] )
    except ( DataError, tomllib.TOMLDecodeError ) as e:
        raise DataError( f'{path.name}: {e}' ) from e

def files():
    """The files with definitions, sorted by name."""
    return sorted( validation_dir.glob('*.toml') )

def load_all():
    """The definitions of all materials, sorted by name."""
    return [ load_file( f ) for f in files() ]

def data_ids( matdefs, source ):
    """IDs of all data sets of a source which are referred to."""
    return sorted( { d.id for m in matdefs for p in m.plots
                     for d in p.data if d.source == source } )
