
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

from .errors import DataError

# Energy times wavelength squared of a neutron (eV*angstrom^2), as in
# NCrystal:
_ekin_wlsq = 0.081804209605330899

_energy_units = { 'EV' : 1.0, 'KEV' : 1e3, 'MEV' : 1e6, 'MILLI-EV' : 1e-3,
                  'MICRO-EV' : 1e-6 }
_xs_units = { 'B' : 1.0, 'MB' : 1e-3 }
_temp_offsets = { 'K' : 0.0, 'DEG-K' : 0.0, 'DEG-C' : 273.15 }

# Columns which are not used (errors and resolutions of the energy, the
# thickness of the sample, systematic uncertainties given apart from the
# others, flags referring to remarks, and other information). Other unknown
# columns are errors, so that nothing is ignored by accident:
_unused_columns = { 'EN-ERR', 'EN-RSL', 'EN-ERR-DIG', 'ERR-DIG', 'EN-NRM',
                    'MONIT', 'TEMP-ERR', 'THICKNESS', 'ERR-SYS', 'FLAG',
                    'MISC', 'MISC1', 'MISC2' }

# Columns with the uncertainty of the cross section, in order of preference
# (the total uncertainty where given, otherwise the statistical one):
_err_columns = ( 'DATA-ERR', 'ERR-T', 'ERR-S' )

@dataclasses.dataclass
class Series:
    """Measured total cross sections (barn) at neutron energies (eV), and
    their uncertainties (0 where not given, None if none are given). The
    temperature (K) of the sample is None if not known."""
    temperature : float | None
    ekin : list
    xs : list
    xs_err : list | None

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

def _convert( name, unit, values, factors ):
    if unit not in factors:
        raise DataError( f'unsupported unit "{unit}" of {name}' )
    return [ ( None if v is None else v * factors[unit] ) for v in values ]

def _wavelengths( name, unit, values ):
    if unit != 'ANGSTROM':
        raise DataError( f'unsupported unit "{unit}" of {name}' )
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
    for source in ( cols, common ):
        for name in _err_columns:
            if name not in source:
                continue
            unit, values = source[name]
            if len( values ) == 1:
                values = values * len( xs )
            if unit == 'PER-CENT':
                return [ ( 0.0 if None in ( v, x ) else abs( x ) * v / 100 )
                         for v, x in zip( values, xs, strict = True ) ]
            return [ v or 0.0 for v in _convert( name, unit, values,
                                                 _xs_units ) ]
    return None

def _temperatures( cols, common, n ):
    # Temperature (K) of each of the n points, or None if not given.
    for source in ( cols, common ):
        if 'TEMP' in source:
            unit, values = source['TEMP']
            if unit not in _temp_offsets:
                raise DataError( f'unsupported unit "{unit}" of TEMP' )
            if len( values ) == 1:
                values = values * n
            return [ ( None if v is None else v + _temp_offsets[unit] )
                     for v in values ]
    return [ None ] * n

def exfor_series( record ):
    """Converts a cached EXFOR subentry with total cross sections to a list
    of Series objects, one for each sample temperature in the data."""
    subent = record['subentry']
    try:
        # Tables can hold other quantities as well (e.g. the transmission):
        reactions = { pointer : r['x4_code']
                      for pointer, r in record['reactions'].items() }
        pointers = [ pointer for pointer, code in reactions.items()
                     if '(N,TOT)' in code and 'SIG' in code ]
        if len( pointers ) != 1:
            raise DataError( 'not a single total neutron cross section'
                             f' (reactions: {list(reactions.values())})' )
        cols = _columns( record['data'], pointers[0] )
        common = _columns( record['entry_common'], pointers[0] )
        common.update( _columns( record['common'], pointers[0] ) )
        used = { 'EN', 'EN-MEAN', 'EN-MIN', 'EN-MAX', 'WVE-LN', 'DATA',
                 'TEMP', *_err_columns }
        unknown = set( cols ) - used - _unused_columns
        if unknown:
            raise DataError( f'unsupported columns: {sorted(unknown)}' )
        if 'DATA' not in cols:
            raise DataError( 'no DATA column' )
        xs = _convert( 'DATA', *cols['DATA'], _xs_units )
        # The energy can be common to all points (e.g. for measurements
        # with samples of different thickness):
        energy_cols = { k : ( ( u, v * len( xs ) ) if len( v ) == 1
                              else ( u, v ) )
                        for k, ( u, v ) in common.items() } | cols
        ekin = _energies( energy_cols )
        err = _errors( cols, common, xs )
        temp = _temperatures( cols, common, len( xs ) )
    except DataError as e:
        raise DataError( f'EXFOR subentry {subent}: {e}' ) from e

    series = {}
    for i, ( e, x, t ) in enumerate( zip( ekin, xs, temp, strict = True ) ):
        if e is None or x is None:
            continue
        s = series.setdefault( t, Series( t, [], [], err and [] ) )
        s.ekin.append( e )
        s.xs.append( x )
        if err:
            s.xs_err.append( err[i] )
    if not series:
        raise DataError( f'EXFOR subentry {subent}: no data points' )
    return list( series.values() )
