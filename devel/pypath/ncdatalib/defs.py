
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
import tomllib

from . import exfor
from .errors import DataError
from .paths import validation_dir

plot_kinds = ( 'total_xs', )

@dataclasses.dataclass
class DataRef:
    """Reference to a measured data set (an EXFOR subentry)."""
    exfor : str
    divide_by : float = 1.0
    note : str = ''

@dataclasses.dataclass
class PlotDef:
    kind : str
    cfg : list
    data : list
    comment : str = ''
    xrange : tuple | None = None
    yrange : tuple | None = None

@dataclasses.dataclass
class MaterialDef:
    """The plots of a material (the name of an NCrystal data file)."""
    material : str
    plots : list

    def cfgstr( self, cfg ):
        # The full cfg-string of an entry in the cfg list of a plot: either
        # parameters for the material, or a complete cfg-string.
        if '.ncmat' in cfg:
            return cfg
        return f'{self.material};{cfg}' if cfg else self.material

def _take( table, key, kind, default = None, *, required = False ):
    # Removes and returns an item of a table, checking its type.
    if key not in table:
        if required:
            raise DataError( f'missing "{key}"' )
        return default
    value = table.pop( key )
    if kind is float and isinstance( value, int ):
        value = float( value )
    if not isinstance( value, kind ) or isinstance( value, bool ):
        raise DataError( f'invalid value of "{key}"' )
    return value

def _no_more( table, what ):
    if table:
        raise DataError( f'unknown keys in {what}: {sorted(table)}' )

def _range( table, key ):
    value = _take( table, key, list )
    if value is None:
        return None
    if not ( len( value ) == 2
             and all( isinstance( v, ( int, float ) ) for v in value )
             and 0 < value[0] < value[1] ):
        raise DataError( f'"{key}" must be two increasing positive numbers' )
    return ( float( value[0] ), float( value[1] ) )

def _dataref( table ):
    ref = DataRef( exfor = _take( table, 'exfor', str, required = True ),
                   divide_by = _take( table, 'divide_by', float, 1.0 ),
                   note = _take( table, 'note', str, '' ) )
    _no_more( table, 'data' )
    exfor.check_id( ref.exfor )
    if not ref.divide_by > 0:
        raise DataError( '"divide_by" must be positive' )
    return ref

def _plotdef( table ):
    plot = PlotDef( kind = _take( table, 'kind', str, required = True ),
                    cfg = _take( table, 'cfg', list, required = True ),
                    data = _take( table, 'data', list, required = True ),
                    comment = _take( table, 'comment', str, '' ),
                    xrange = _range( table, 'xrange' ),
                    yrange = _range( table, 'yrange' ) )
    _no_more( table, 'plot' )
    if plot.kind not in plot_kinds:
        raise DataError( f'unknown kind of plot: "{plot.kind}"' )
    if not plot.cfg or not all( isinstance( c, str ) for c in plot.cfg ):
        raise DataError( '"cfg" must be a list of at least one text' )
    if len( set( plot.cfg ) ) != len( plot.cfg ):
        raise DataError( 'repeated entries in "cfg"' )
    if not plot.data or not all( isinstance( d, dict ) for d in plot.data ):
        raise DataError( 'a plot needs at least one [[plot.data]] table' )
    plot.data = [ _dataref( d ) for d in plot.data ]
    return plot

def load_file( path ):
    """Loads the definitions of one material. Raises DataError if invalid."""
    try:
        table = tomllib.loads( path.read_text() )
        plots = _take( table, 'plot', list, required = True )
        _no_more( table, 'file' )
        if not plots or not all( isinstance( p, dict ) for p in plots ):
            raise DataError( 'at least one [[plot]] table is needed' )
        return MaterialDef( material = path.stem + '.ncmat',
                            plots = [ _plotdef( p ) for p in plots ] )
    except ( DataError, tomllib.TOMLDecodeError ) as e:
        raise DataError( f'{path.name}: {e}' ) from e

def load_all():
    """The definitions of all materials, sorted by name."""
    return [ load_file( f ) for f in sorted( validation_dir.glob('*.toml') ) ]

def exfor_ids( matdefs ):
    """All EXFOR subentries referred to."""
    return sorted( { d.exfor for m in matdefs for p in m.plots
                     for d in p.data } )
