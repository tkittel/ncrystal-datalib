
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

"""Conversion of cached data to the units and layout used on the website."""

import dataclasses
import math
import re

from .errors import DataError

# Energy times wavelength squared of a neutron (eV*angstrom^2), as in
# NCrystal:
_ekin_wlsq = 0.081804209605330899

_energy_units = { 'EV' : 1.0, 'KEV' : 1e3, 'MEV' : 1e6, 'MILLI-EV' : 1e-3,
                  'MICRO-EV' : 1e-6 }
_xs_units = { 'B' : 1.0, 'MB' : 1e-3 }
_temp_offsets = { 'K' : 0.0, 'DEG-K' : 0.0, 'DEG-C' : 273.15 }

# Fields of a parsed EXFOR reaction code which make it a total cross section
# (SIG/TMP: as a function of the temperature):
_process = 'N,TOT'
_quantities = { 'SIG', 'SIG/TMP' }

# The values of its other fields which are accepted (BA: bound atoms, AV:
# averaged over energy intervals, TMP: at temperatures given in the data).
# Others are errors. Values which are not measured (SF9) are shown as
# calculated:
_not_measured = { 'CALC', 'EVAL', 'DERIV', 'RECOM' }
_accepted = { 'sf4' : { None }, 'sf5' : { None, 'BA' }, 'sf7' : { None },
              'sf8' : { None, 'AV', 'TMP' }, 'sf9' : { None, *_not_measured } }

# Columns which are not used (errors and resolutions of the energy, the
# thickness of the sample, partial and systematic uncertainties given apart
# from the others, flags referring to remarks, and other information). Other
# unknown columns are errors, so that nothing is ignored by accident:
_unused_columns = { 'EN-ERR', 'EN-RSL', 'EN-ERR-DIG', 'ERR-DIG', 'EN-NRM',
                    'MONIT', 'TEMP-ERR', 'THICKNESS', 'ERR-SYS', 'ERR-1',
                    'ERR-2', 'ERR-3', 'ERR-4', 'FLAG', 'MISC', 'MISC1',
                    'MISC2' }

# Columns with the neutron energy or wavelength:
_energy_columns = ( 'EN', 'EN-MEAN', 'EN-MIN', 'EN-MAX', 'WVE-LN' )

# Columns with the uncertainty of the cross section, in order of preference
# (the total uncertainty where given, otherwise the statistical one):
_err_columns = ( 'DATA-ERR', 'ERR-T', 'ERR-S' )

@dataclasses.dataclass
class Series:
    """Measured values y at points x, and their uncertainties (0 where not
    given, None if none are given), in the units of the quantity (see
    literature.quantities): e.g. total cross sections (barn) at neutron
    energies (eV). The temperature (K) of the sample is None if not known,
    or if x is the temperature. Phonon dispersions have the direction of
    the wave vector (a label, e.g. "Gamma-Z"), and can have a label of the
    branch (e.g. "A1 2"), and how they were measured (method). Sound
    velocities have one value and no x. Anisotropic displacements have the
    site (an element or label, with a position of it if given) and the
    component (e.g. "U11"). Neutron-weighted densities of states have what
    they are calculated with (gdos): the kind of cross section ("xs"), and
    the resolution ("fwhm", meV) and momentum transfer ("q", 1/angstrom) as
    [a, b] for a + b E at energy E (meV)."""
    temperature : float | None
    x : list
    y : list
    y_err : list | None
    direction : str | None = None
    branch : str | None = None
    method : str | None = None
    site : str | None = None
    position : list | None = None
    component : str | None = None
    gdos : dict | None = None

# Isotopes which are the only one of their element in nature, so that a target
# of one is the natural element:
_one_isotope = { 'Be-9', 'F-19', 'Na-23', 'Al-27', 'P-31', 'Sc-45', 'Mn-55',
                 'Co-59', 'As-75', 'Y-89', 'Nb-93', 'Rh-103', 'I-127',
                 'Cs-133', 'Pr-141', 'Tb-159', 'Ho-165', 'Tm-169', 'Au-197',
                 'Bi-209' }

def _is_total_xs( reaction ):
    # Whether a reaction of the cache is a total cross section, which must
    # then be measured and of a known kind.
    parts = reaction['children']
    if reaction['math_expression'] or len( parts ) != 1:
        return False
    r, = parts
    if r['process'] != _process or r['sf6'] not in _quantities:
        return False
    if any( r[k] not in v for k, v in _accepted.items() ):
        raise DataError( f'unsupported reaction: {reaction["x4_code"]}' )
    return True

def _columns( table, pointer = None ):
    # Dictionary of name -> (unit,values) of a table from EXFOR. In a table
    # with several quantities, the headings of their columns end with a
    # pointer (e.g. "DATA      2"): only those with the given one are kept.
    if not table:
        return {}
    cols = {}
    for head, unit, values in zip( table['heads'], table['units'],
                                   table['data'], strict = True ):
        name, _, head_pointer = head.partition(' ')
        if head_pointer.strip() not in ( '', pointer ):
            continue
        if name in cols:
            raise DataError( f'more than one "{name}" column' )
        cols[name] = ( unit, values )
    return cols

def _expanded( name, values, n ):
    # The values of a column for n points (a common column can have one).
    if len( values ) == 1:
        return values * n
    if len( values ) != n:
        raise DataError( f'{len(values)} values of {name} for {n} points' )
    return values

def _convert( name, unit, values, factors ):
    if unit not in factors:
        raise DataError( f'unsupported unit "{unit}" of {name}' )
    return [ ( None if v is None else v * factors[unit] ) for v in values ]

def _wavelengths( name, unit, values ):
    if unit != 'ANGSTROM':
        raise DataError( f'unsupported unit "{unit}" of {name}' )
    if any( v is not None and not v > 0 for v in values ):
        raise DataError( f'{name} must be positive' )
    return [ ( None if v is None else _ekin_wlsq / v**2 ) for v in values ]

def _energies( cols ):
    for name in ( 'EN', 'EN-MEAN' ):
        if name in cols:
            if cols[name][0] == 'ANGSTROM':
                # Wavelengths are sometimes given in place of energies.
                return _wavelengths( name, *cols[name] )
            return _convert( name, *cols[name], _energy_units )
    if 'EN-MIN' in cols and 'EN-MAX' in cols:
        # Averages over energy intervals are shown at the middle of these:
        lo, hi = ( _convert( name, *cols[name], _energy_units )
                   for name in ( 'EN-MIN', 'EN-MAX' ) )
        return [ ( None if None in ( a, b ) else 0.5 * ( a + b ) )
                 for a, b in zip( lo, hi, strict = True ) ]
    if 'WVE-LN' in cols:
        return _wavelengths( 'WVE-LN', *cols['WVE-LN'] )
    raise DataError( 'no column with neutron energy or wavelength' )

def _errors( cols, common, xs ):
    # Uncertainties of the cross sections, which can be given per point or
    # as a common value, and absolute or in percent of the cross section.
    # Each point gets the first one given for it in the order of preference
    # (0 if none), and a column of the data table comes before a common one.
    found = []
    for name in _err_columns:
        for source in ( cols, common ):
            if name not in source:
                continue
            unit, values = source[name]
            values = _expanded( name, values, len( xs ) )
            if unit == 'PER-CENT':
                found.append( [ ( None if None in ( v, x )
                                  else abs( x ) * v / 100 )
                                for v, x in zip( values, xs, strict = True ) ] )
            else:
                found.append( _convert( name, unit, values, _xs_units ) )
    if not found:
        return None
    return [ next( ( v for v in point if v is not None ), 0.0 )
             for point in zip( *found, strict = True ) ]

def _temperatures( cols, common, n ):
    # Temperature (K) of each of the n points, or None if not given.
    for source in ( cols, common ):
        if 'TEMP' in source:
            unit, values = source['TEMP']
            if unit not in _temp_offsets:
                raise DataError( f'unsupported unit "{unit}" of TEMP' )
            return [ ( None if v is None else v + _temp_offsets[unit] )
                     for v in _expanded( 'TEMP', values, n ) ]
    return [ None ] * n

def _pointer( record ):
    # Tables can hold other quantities as well (e.g. the transmission):
    reactions = record['reactions']
    pointers = [ p for p, r in reactions.items() if _is_total_xs( r ) ]
    if len( pointers ) != 1:
        codes = [ r['x4_code'] for r in reactions.values() ]
        raise DataError( f'not a single total neutron cross section'
                         f' (reactions: {codes})' )
    return pointers[0]

def _series( record ):
    pointer = _pointer( record )
    cols = _columns( record['data'], pointer )
    common = _columns( record['entry_common'], pointer )
    common.update( _columns( record['common'], pointer ) )
    used = { 'DATA', 'TEMP', *_energy_columns, *_err_columns }
    unknown = ( set( cols ) | set( common ) ) - used - _unused_columns
    if unknown:
        raise DataError( f'unsupported columns: {sorted(unknown)}' )
    if 'DATA' not in cols:
        raise DataError( 'no DATA column' )
    xs = _convert( 'DATA', *cols['DATA'], _xs_units )
    n = len( xs )
    for name, ( _, values ) in cols.items():
        if len( values ) != n:
            raise DataError( f'{len(values)} values of {name} for {n} points' )
    # The energy can be common to all points (e.g. for measurements with
    # samples of different thickness):
    energy_cols = { k : ( u, _expanded( k, v, n ) )
                    for k, ( u, v ) in common.items()
                    if k in _energy_columns } | cols
    ekin = _energies( energy_cols )
    err = _errors( cols, common, xs )
    temp = _temperatures( cols, common, n )

    series = {}
    for i, ( e, x, t ) in enumerate( zip( ekin, xs, temp, strict = True ) ):
        if e is None or x is None:
            continue
        if not ( math.isfinite( e ) and e > 0 and math.isfinite( x ) ):
            raise DataError( f'point with energy {e} eV and cross section'
                             f' {x} barn' )
        if err and not ( math.isfinite( err[i] ) and err[i] >= 0 ):
            raise DataError( f'uncertainty {err[i]} barn at {e} eV' )
        s = series.setdefault( t, Series( t, [], [], err and [] ) )
        s.x.append( e )
        s.y.append( x )
        if err:
            s.y_err.append( err[i] )
    if not series:
        raise DataError( 'no data points' )
    return list( series.values() )

def exfor_series( record ):
    """Converts a cached EXFOR subentry with total cross sections to a list
    of Series objects, one for each sample temperature in the data."""
    try:
        return _series( record )
    except DataError as e:
        raise DataError( f'EXFOR subentry {record["subentry"]}: {e}' ) from e
    except ( KeyError, TypeError, ValueError, ZeroDivisionError ) as e:
        raise DataError( f'EXFOR subentry {record["subentry"]}: malformed'
                         f' data ({type(e).__name__}: {e})' ) from e

def exfor_target( record ):
    """The target of a cached subentry if it is a single isotope (e.g.
    "Ba-138") and not the natural element, else None."""
    # (e.g. "56-BA-138", "56-BA-0" for the natural element, or "1-H-WTR" for
    # a compound)
    code = record['reactions'][_pointer( record )]['children'][0]['target']
    m = re.fullmatch( r'\d+-([A-Z]+)-([1-9]\d*)', code )
    name = m and f'{m[1].capitalize()}-{m[2]}'
    return None if name in _one_isotope else name

def exfor_calculated( record ):
    """The EXFOR code (e.g. "CALC") of a cached subentry whose values are not
    measured, else None."""
    sf9 = record['reactions'][_pointer( record )]['children'][0]['sf9']
    return sf9 if sf9 in _not_measured else None
