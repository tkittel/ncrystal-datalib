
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

"""Writes the validation data in the form used by the website.

The result is a JSON file per material with its plots, including the
measured data, with where each data set comes from and the terms under which
it is shown (see terms.py), and index.json with the list of materials. The
values are converted to those of the curves of NCrystal: total cross
sections in barn per atom against energies in eV, heat capacities and
entropies per atom in units of the Boltzmann constant (with the electronic
contribution subtracted where given), and mean squared displacements along
a direction in square angstrom. Densities of states are as given, against
energies in meV, and phonon dispersions are energies in meV against the
reduced wave vector, with sound velocities as hbar times the velocity
(meV angstrom), the slope of the energy against the wave vector.
Anisotropic displacements are in square angstrom. Data files of the
materials ([[datafile]]) are written next to them, for the curves made with
them.
"""

import json
import math
import shutil

from . import defs, literature
from .defs import sources
from .errors import DataError
from .paths import buildinfo_file, datafiles_dir, sitedata_dir

# The molar gas constant (J/(K mol)), which is the Boltzmann constant per
# mole:
_gas_constant = 8.31446261815324
# The reduced Planck constant (meV s) times 1e10 (angstrom per metre):
_hbar_meV_AA_s_per_m = 6.582119569509066e-13 * 1e10

def _rounded( values ):
    # Limited to 9 significant digits, for smaller files.
    return [ float( f'{v:.9g}' ) for v in values ]

def _values( kind, quantity, ref, s ):
    # The values and uncertainties of a series (see the top of the file).
    y, err = s.y, s.y_err
    # (gamma T is the electronic heat capacity, and also the entropy)
    if defs.plot_kinds[kind].thermodynamic:
        # Half the range of gamma is taken as its uncertainty:
        lo, hi = ref.gamma or ( 0.0, 0.0 )
        y = [ v - 0.5 * ( lo + hi ) * t
              for v, t in zip( y, s.x, strict = True ) ]
        if err or hi > lo:
            err = [ math.hypot( e, 0.5 * ( hi - lo ) * t ) for e, t
                    in zip( err or [ 0.0 ] * len( y ), s.x, strict = True ) ]
    scale = { 'total_xs' : 1.0 / ref.divide_by,
              'heat_capacity' : 1.0 / ( ref.divide_by * _gas_constant ),
              'entropy' : 1.0 / ( ref.divide_by * _gas_constant ),
              'debye_waller_b' : 1.0 / ( 8 * math.pi**2 ),
              'sound_velocity' : _hbar_meV_AA_s_per_m }.get( quantity, 1.0 )
    return ( [ v * scale for v in y ],
             err and [ v * scale for v in err ] )

def data_quantity( kind, ref, directions = () ):
    """The quantity of a data set, which must be one of a kind of plot (and
    be calculated, to be drawn as a line or tied to phonon spectra), and
    whose series must be along the directions given, where given, and with
    increasing points if drawn as lines."""
    source = sources[ref.source]
    record = source.load( ref.id )
    if ref.line and not source.calculated( record ):
        raise DataError( f'{ref.id}: "line" is only for calculated values' )
    if ( ref.vdos_of_cfg is not None or ref.vdos_of_datafile ) and not (
            source.calculated( record ) ):
        raise DataError( f'{ref.id}: "vdos_of_cfg" and "vdos_of_datafile"'
                         f' are only for calculated values' )
    quantity = source.quantity( record )
    series = source.series( record )
    labelled = bool( source.calculated( record )
                     and any( s.branch for s in series ) )
    # (sound velocities are always labelled: the reason is optional there)
    if bool( ref.branch_reason ) != labelled and not (
            labelled and quantity == 'sound_velocity' ):
        raise DataError( f'{ref.id}: "branch_reason" is needed for'
                         f' calculated phonon dispersions with labels of'
                         f' branches, and only there' )
    for i, s in enumerate( series, 1 ):
        if directions and s.direction not in ( *directions, 'Gamma' ):
            raise DataError( f'{ref.id}, series {i}: direction'
                             f' "{s.direction}", which is not in'
                             f' "directions"' )
        if ref.line and not literature.strictly_increasing( s.x ):
            raise DataError( f'{ref.id}, series {i}: the points of data drawn'
                             f' as a line must be strictly increasing' )
    if quantity is None:
        raise DataError( f'{ref.id} is a data file, not data of a plot' )
    if quantity not in defs.plot_kinds[kind].quantities:
        raise DataError( f'{ref.id} has data of "{quantity}", which is not'
                         f' shown in plots of kind "{kind}"' )
    rules = defs.plot_kinds[kind]
    if rules.of_all_atoms and bool( ref.element ) == (
            quantity in rules.of_all_atoms ):
        raise DataError( f'{ref.id}: "element" is '
                         + ( 'not for' if ref.element else 'needed for' )
                         + f' data of "{quantity}"' )
    return quantity

def check_directions( plot ):
    """Each direction of a plot of phonon dispersions has data. Energies at
    the zone centre ("Gamma") are drawn at the start of the path, and sound
    velocities from the start of their direction, which must then start
    there, and have its wave vector per unit of the reduced wave vector in
    "direction_vectors" (as must only those)."""
    series = [ ( sources[d.source].quantity( r ), s ) for d in plot.data
               for r in [ sources[d.source].load( d.id ) ]
               for s in sources[d.source].series( r ) ]
    found = { s.direction for _, s in series }
    lacking = [ d for d in plot.directions if d not in found ]
    if lacking:
        raise DataError( 'no data along ' + ', '.join(
            f'"{d}"' for d in lacking ) )
    from_gamma = { s.direction for q, s in series if q == 'sound_velocity' }
    if 'Gamma' in found - from_gamma:
        from_gamma.add( plot.directions[0] )
    if 'Gamma' in from_gamma:
        raise DataError( 'sound velocities along "Gamma": give a direction' )
    for d in sorted( from_gamma ):
        if not d.startswith( 'Gamma' ):
            raise DataError( f'"{d}" must start at the zone centre (its name'
                             f' with "Gamma"): energies at the zone centre'
                             f' are drawn at the start of the path, and'
                             f' sound velocities from that of their'
                             f' direction' )
    velocities = from_gamma & { s.direction for q, s in series
                                if q == 'sound_velocity' }
    if set( plot.direction_vectors ) != velocities:
        raise DataError( '"direction_vectors" must give the vectors of the'
                         ' directions with sound velocities, and only'
                         ' those' )

def _vdos_of( matdef, ref ):
    # The cfg-string of the phonon spectra a dispersion is of, with the
    # label of its [[datafile]] if of one.
    if ref.vdos_of_cfg is not None:
        return { 'cfg' : matdef.cfgstr( ref.vdos_of_cfg ), 'datafile' : None }
    if not ref.vdos_of_datafile:
        return None
    d, = [ d for d in matdef.datafiles
           if ref.vdos_of_datafile in ( d.file, d.literature ) ]
    return { 'cfg' : datafile_name( d ), 'datafile' : d.label }

def _dataset( kind, ref, matdef = None, directions = () ):
    source = sources[ref.source]
    record = source.load( ref.id )
    quantity = data_quantity( kind, ref, directions )
    info = source.describe( record )
    series = []
    for s in sorted( source.series( record ),
                     key = lambda s : s.temperature or 0.0 ):
        y, err = _values( kind, quantity, ref, s )
        series.append( {
            'temperature' : s.temperature,
            'direction' : s.direction,
            'branch' : s.branch,
            'method' : s.method,
            'site' : s.site,
            'position' : s.position,
            'component' : s.component,
            'gdos' : s.gdos,
            'extra' : ref.extra or ref.is_extra_temperature( s.temperature ),
            'x' : _rounded( s.x ),
            'y' : _rounded( y ),
            'y_err' : err and _rounded( err ),
        } )
    return {
        'label' : _label( source, ref.id, info ),
        'calculated' : source.calculated( record ),
        'line' : ref.line,
        'line_reason' : ref.line_reason,
        'vdos_of' : _vdos_of( matdef, ref ),
        'branch_reason' : ref.branch_reason,
        'note' : ref.note,
        'quantity' : quantity,
        'divide_by' : ref.divide_by,
        'element' : ref.element or None,
        'target' : source.target( record ),
        'gamma' : ref.gamma and list( ref.gamma ),
        'gamma_reference' : ref.gamma_reference,
        'gamma_reason' : ref.gamma_reason,
        'extra' : ref.extra,
        'source' : info,
        'series' : series,
    }

def _label( source, dataid, info ):
    # First author and year.
    authors, year = info['authors'], info['year']
    label = authors[0] if authors else f'{source.name} {dataid}'
    if len( authors ) > 1:
        label += ' et al.'
    if year:
        label += f' ({year})'
    return label

def _vdos( part ):
    # A density of states of "from_vdos" (energies in meV).
    record = literature.load( part.id )
    info = literature.describe( record )
    s, = literature.series( record )
    return { 'element' : part.element,
             'label' : _label( literature, part.id, info ),
             'calculated' : literature.calculated( record ),
             'source' : info,
             'x' : _rounded( s.x ),
             'y' : _rounded( s.y ) }

def datafile_name( d ):
    """The data name of a [[datafile]] on the website."""
    return ( f'datafiles/{d.file}' if d.file
             else f'literature/{d.literature}.ncmat' )

def _datafile( d ):
    return { 'name' : datafile_name( d ),
             'label' : d.label,
             'reason' : d.reason,
             'extra' : d.extra,
             'source' : ( literature.describe( literature.load( d.literature ) )
                          if d.literature else None ) }

def _datafile_text( d ):
    return ( ( datafiles_dir / d.file ).read_text() if d.file
             else literature.datafile( literature.load( d.literature ) ) )

def _plot( matdef, plot ):
    datasets = [ _dataset( plot.kind, d, matdef, plot.directions )
                 for d in plot.data ]
    check_directions( plot )
    return {
        'kind' : plot.kind,
        'title' : plot.title,
        'cfgs' : [ matdef.cfgstr( c ) for c in plot.cfg ],
        'extra_cfgs' : [ matdef.cfgstr( c ) for c in plot.extra_cfg ],
        'comment' : plot.comment,
        'xmin' : plot.xmin,
        'xmax' : plot.xmax,
        'ymin' : plot.ymin,
        'ymax' : plot.ymax,
        'datasets' : datasets,
        'directions' : plot.directions,
        'direction_vectors' : plot.direction_vectors,
        'no_data_reason' : plot.no_data_reason,
        'from_vdos' : [ { 'extra' : f.extra,
                          'parts' : [ _vdos( v ) for v in f.parts ] }
                        for f in plot.from_vdos ],
    }

def of_build( matdefs, buildinfo = buildinfo_file ):
    """The materials whose data files are in the WebAssembly module: all,
    unless it was built with only some (wasm/build.py --only)."""
    only = None
    if buildinfo.is_file():
        only = json.loads( buildinfo.read_text() ).get( 'stdlib_only' )
    if only is None:
        return matdefs
    return [ m for m in matdefs if m.material in only ]

def write( matdefs, outdir = sitedata_dir ):
    """Writes the files for the given materials to the output directory, and
    removes other files there. Files are only written if their contents
    change, so that their times of modification tell the build what
    changed."""
    files = { f'{m.material}.json' : json.dumps( {
        'material' : m.material,
        'datafiles' : [ _datafile( d ) for d in m.datafiles ],
        'plots' : [ _plot( m, p ) for p in m.plots ] }, allow_nan = False )
              for m in matdefs }
    files['index.json'] = json.dumps(
        { 'materials' : [ m.material for m in matdefs ],
          'summaries' : { m.material : { 'paragraphs' : m.summary,
                                         'ncrystal' : m.summary_ncrystal }
                          for m in matdefs if m.summary } } )
    for m in matdefs:
        for d in m.datafiles:
            files[datafile_name( d )] = _datafile_text( d )
    outdir.mkdir( parents = True, exist_ok = True )
    for path in sorted( outdir.rglob('*'), reverse = True ):
        name = path.relative_to( outdir ).as_posix()
        if path.is_dir():
            if not any( f.startswith( name + '/' ) for f in files ):
                shutil.rmtree( path )
        elif name not in files:
            path.unlink()
    for name, text in files.items():
        path = outdir / name
        path.parent.mkdir( parents = True, exist_ok = True )
        if not path.is_file() or path.read_text() != text:
            path.write_text( text )
