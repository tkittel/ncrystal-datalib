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

import pytest
from ncdatalib.errors import DataError
from ncdatalib.normalise import exfor_calculated, exfor_series, exfor_target

def parsed( code ):
    # A reaction as in the cache, of a code of the form "(T(P),SF5,...)".
    target, _, rest = code[1:-1].partition( '(' )
    process, _, fields = rest.partition( ')' )
    sfs = ( fields.split( ',' )[1:] + [ '' ] * 5 )[:5]
    child = { 'target' : target, 'process' : process, 'sf4' : None,
              'operator' : None, 'x4_code' : code }
    child.update( ( f'sf{i}', v or None ) for i, v in enumerate( sfs, 5 ) )
    return { 'x4_code' : code, 'math_expression' : None,
             'children' : [ child ] }

def record( heads, units, data, *, common = None, entry_common = None,
            reaction = '(13-AL-27(N,TOT),,SIG)', reactions = None ):
    def table( t ):
        return t and { 'heads' : t[0], 'units' : t[1], 'data' : t[2] }
    return { 'subentry' : '12345002',
             'reactions' : { pointer : parsed( code ) for pointer, code
                             in ( reactions or { '0' : reaction } ).items() },
             'entry_common' : table( entry_common ),
             'common' : table( common ),
             'data' : table( ( heads, units, data ) ) }

def test_units():
    s, = exfor_series( record( [ 'EN', 'DATA' ], [ 'MILLI-EV', 'MB' ],
                               [ [ 1.0, 25.0 ], [ 1500.0, 2000.0 ] ] ) )
    assert s.temperature is None
    assert s.x == pytest.approx( [ 0.001, 0.025 ] )
    assert s.y == pytest.approx( [ 1.5, 2.0 ] )
    assert s.y_err is None
    s, = exfor_series( record( [ 'EN', 'DATA' ], [ 'MICRO-EV', 'B' ],
                               [ [ 2.0 ], [ 3.0 ] ] ) )
    assert s.x == pytest.approx( [ 2e-6 ] )

def test_wavelength():
    s, = exfor_series( record( [ 'WVE-LN', 'DATA' ], [ 'ANGSTROM', 'B' ],
                               [ [ 1.8 ], [ 3.0 ] ] ) )
    # 1.8 angstrom is the wavelength of a 25.25 meV neutron:
    assert s.x == pytest.approx( [ 0.02525 ], rel = 1e-3 )
    # Wavelengths are also found in the energy column:
    s, = exfor_series( record( [ 'EN', 'DATA' ], [ 'ANGSTROM', 'B' ],
                               [ [ 1.8 ], [ 3.0 ] ] ) )
    assert s.x == pytest.approx( [ 0.02525 ], rel = 1e-3 )

def test_errors():
    heads, units = [ 'EN', 'DATA', 'ERR-S', 'ERR-T' ], [ 'EV', 'B', 'B', 'B' ]
    data = [ [ 1.0, 2.0 ], [ 10.0, 20.0 ], [ 0.1, 0.2 ], [ 0.5, None ] ]
    s, = exfor_series( record( heads, units, data ) )
    # The total uncertainty is preferred, and the statistical one used where
    # it is missing:
    assert s.y_err == [ 0.5, 0.2 ]
    # (and 0 where none is given)
    data[2][1] = None
    s, = exfor_series( record( heads, units, data ) )
    assert s.y_err == [ 0.5, 0.0 ]
    # A common total uncertainty is preferred to a statistical one per point:
    s, = exfor_series( record( heads[:3], units[:3], data[:3],
                               common = ( [ 'DATA-ERR' ], [ 'PER-CENT' ],
                                          [ [ 10.0 ] ] ) ) )
    assert s.y_err == pytest.approx( [ 1.0, 2.0 ] )
    # A common uncertainty in percent:
    s, = exfor_series( record( [ 'EN', 'DATA' ], [ 'EV', 'B' ],
                               [ [ 1.0, 2.0 ], [ 10.0, 20.0 ] ],
                               common = ( [ 'DATA-ERR' ], [ 'PER-CENT' ],
                                          [ [ 5.0 ] ] ) ) )
    assert s.y_err == pytest.approx( [ 0.5, 1.0 ] )

def test_unused_columns():
    # Columns which are not needed for the comparison are ignored:
    heads = [ 'EN', 'EN-RSL', 'DATA', 'ERR-SYS', 'FLAG' ]
    units = [ 'EV', 'EV', 'B', 'B', 'NO-DIM' ]
    data = [ [ 1.0 ], [ 0.1 ], [ 5.0 ], [ 0.2 ], [ 1.0 ] ]
    s, = exfor_series( record( heads, units, data ) )
    assert ( s.x, s.y, s.y_err ) == ( [ 1.0 ], [ 5.0 ], None )

def test_several_quantities():
    # Of a table which also has another quantity, the columns of the cross
    # section are used:
    reactions = { '1' : '(13-AL-27(N,TOT),,TRN)',
                  '2' : '(13-AL-27(N,TOT),,SIG)' }
    heads = [ 'EN', 'DATA      1', 'DATA-ERR  1', 'DATA      2', 'DATA-ERR  2' ]
    units = [ 'EV', 'NO-DIM', 'NO-DIM', 'B', 'B' ]
    data = [ [ 1.0 ], [ 0.9 ], [ 0.01 ], [ 5.0 ], [ 0.2 ] ]
    s, = exfor_series( record( heads, units, data, reactions = reactions ) )
    assert ( s.x, s.y, s.y_err ) == ( [ 1.0 ], [ 5.0 ], [ 0.2 ] )
    # It is not known which to use of several cross sections:
    reactions['1'] = reactions['2']
    with pytest.raises( DataError, match = 'not a single total' ):
        exfor_series( record( heads, units, data, reactions = reactions ) )

def test_temperatures():
    # One series per temperature, and points without a value are skipped:
    series = exfor_series( record( [ 'TEMP', 'EN', 'DATA' ],
                                   [ 'DEG-C', 'EV', 'B' ],
                                   [ [ 20.0, 500.0, 20.0, 20.0 ],
                                     [ 1.0, 1.0, 2.0, 3.0 ],
                                     [ 5.0, 6.0, 7.0, None ] ] ) )
    assert [ s.temperature for s in series ] == [ 293.15, 773.15 ]
    assert series[0].x == [ 1.0, 2.0 ]
    assert series[1].y == [ 6.0 ]
    # A temperature common to the entry:
    s, = exfor_series( record( [ 'EN', 'DATA' ], [ 'EV', 'B' ],
                               [ [ 1.0 ], [ 5.0 ] ],
                               entry_common = ( [ 'TEMP' ], [ 'K' ],
                                                [ [ 77.0 ] ] ) ) )
    assert s.temperature == 77.0

def test_energy_forms():
    # One energy for all points, measured with samples of different
    # thickness:
    s, = exfor_series( record( [ 'THICKNESS', 'DATA' ], [ 'CM', 'B' ],
                               [ [ 1.0, 2.0 ], [ 5.0, 6.0 ] ],
                               common = ( [ 'EN' ], [ 'MILLI-EV' ],
                                          [ [ 2.0 ] ] ) ) )
    assert s.x == [ 0.002, 0.002 ]
    assert s.y == [ 5.0, 6.0 ]
    # Averages over energy intervals:
    s, = exfor_series( record( [ 'EN-MIN', 'EN-MAX', 'DATA' ],
                               [ 'EV', 'EV', 'B' ],
                               [ [ 1.0, 2.0 ], [ 2.0, 4.0 ], [ 5.0, 6.0 ] ] ) )
    assert s.x == [ 1.5, 3.0 ]

@pytest.mark.parametrize( 'kwargs,msg', [
    ( { 'heads' : [ 'EN', 'DATA', 'POL-BM' ],
        'units' : [ 'EV', 'B', 'NO-DIM' ],
        'data' : [ [ 1.0 ], [ 2.0 ], [ 3.0 ] ] }, 'unsupported columns' ),
    ( { 'heads' : [ 'DATA' ], 'units' : [ 'B' ],
        'data' : [ [ 2.0 ] ] }, 'no column with neutron energy' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B/SR' ],
        'data' : [ [ 1.0 ], [ 2.0 ] ] }, 'unsupported unit' ),
    ( { 'heads' : [ 'ANG', 'DATA' ], 'units' : [ 'ADEG', 'B' ],
        'data' : [ [ 1.0 ], [ 2.0 ] ] }, 'unsupported columns' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ None ], [ 2.0 ] ] }, 'no data points' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ 1.0 ], [ 2.0 ] ],
        'reaction' : '(13-AL-27(N,EL),,SIG)' }, 'not a single total' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ 1.0 ], [ 2.0 ] ],
        'reaction' : '(13-AL-27(N,TOT),PAR,SIG)' }, 'unsupported reaction' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ 1.0 ], [ 2.0 ] ],
        'common' : ( [ 'POL-BM' ], [ 'NO-DIM' ], [ [ 1.0 ] ] ) },
      'unsupported columns' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ 1.0, 2.0 ], [ 2.0, 3.0 ] ],
        'common' : ( [ 'ERR-S' ], [ 'B' ], [ [ 0.1, 0.2, 0.3 ] ] ) },
      '3 values of ERR-S for 2 points' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ 1.0, 2.0, 3.0 ], [ 2.0, 3.0, 4.0 ] ],
        'common' : ( [ 'TEMP' ], [ 'K' ], [ [ 10.0, 20.0 ] ] ) },
      '2 values of TEMP for 3 points' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ 1.0 ], [ 2.0, 3.0 ] ] }, '1 values of EN for 2 points' ),
    ( { 'heads' : [ 'WVE-LN', 'DATA' ], 'units' : [ 'ANGSTROM', 'B' ],
        'data' : [ [ 0.0 ], [ 2.0 ] ] }, 'WVE-LN must be positive' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV' ],
        'data' : [ [ 1.0 ], [ 2.0 ] ] }, 'malformed data' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ 0.0 ], [ 2.0 ] ] }, 'point with energy 0.0 eV' ),
    ( { 'heads' : [ 'EN', 'DATA' ], 'units' : [ 'EV', 'B' ],
        'data' : [ [ 1.0 ], [ float( 'nan' ) ] ] }, 'cross section nan' ),
    ( { 'heads' : [ 'EN', 'DATA', 'ERR-T' ], 'units' : [ 'EV', 'B', 'B' ],
        'data' : [ [ 1.0 ], [ 2.0 ], [ -0.1 ] ] }, 'uncertainty -0.1' ),
] )
def test_unsupported( kwargs, msg ):
    with pytest.raises( DataError, match = f'12345002.*{msg}' ):
        exfor_series( record( **kwargs ) )

def test_units_in_the_cache():
    # Units used in the cached EXFOR data:
    s, = exfor_series( record( [ 'EN-MEAN', 'DATA' ], [ 'MEV', 'B' ],
                               [ [ 2.0 ], [ 3.0 ] ],
                               common = ( [ 'TEMP' ], [ 'DEG-K' ],
                                          [ [ 300.0 ] ] ) ) )
    assert s.x == pytest.approx( [ 2e6 ] )
    assert s.temperature == 300.0
    s, = exfor_series( record( [ 'EN', 'DATA' ], [ 'KEV', 'B' ],
                               [ [ 2.0 ], [ 3.0 ] ] ) )
    assert s.x == pytest.approx( [ 2e3 ] )

def test_reaction_codes():
    # The kinds of total cross sections in the cache:
    for code in ( '(13-AL-27(N,TOT),,SIG/TMP)', '(32-GE-0(N,TOT),BA,SIG)',
                  '(1-H-PLE(N,TOT),,SIG,,AV)', '(14-SI-0(N,TOT),,SIG,,TMP)' ):
        s, = exfor_series( record( [ 'EN', 'DATA' ], [ 'EV', 'B' ],
                                   [ [ 1.0 ], [ 5.0 ] ], reaction = code ) )
        assert s.y == [ 5.0 ]
    # Matched on the parsed fields, not on the text of the code:
    rec = record( [ 'EN', 'DATA' ], [ 'EV', 'B' ], [ [ 1.0 ], [ 5.0 ] ] )
    rec['reactions']['0']['children'][0]['sf6'] = 'TRN'
    with pytest.raises( DataError, match = 'not a single total' ):
        exfor_series( rec )
    # Ratios and other expressions are not total cross sections:
    rec = record( [ 'EN', 'DATA' ], [ 'EV', 'B' ], [ [ 1.0 ], [ 5.0 ] ] )
    rec['reactions']['0']['math_expression'] = 'A/B'
    with pytest.raises( DataError, match = 'not a single total' ):
        exfor_series( rec )

@pytest.mark.parametrize( 'reaction, code', [
    ( '(13-AL-27(N,TOT),,SIG)', None ),
    ( '(13-AL-27(N,TOT),,SIG,,,CALC)', 'CALC' ),
    ( '(13-AL-27(N,TOT),,SIG,,,EVAL)', 'EVAL' ),
] )
def test_calculated( reaction, code ):
    r = record( [ 'EN', 'DATA' ], [ 'EV', 'B' ], [ [ 1.0 ], [ 2.0 ] ],
                reaction = reaction )
    assert exfor_series( r )[0].y == [ 2.0 ]
    assert exfor_calculated( r ) == code

@pytest.mark.parametrize( 'target, name', [
    ( '56-BA-138', 'Ba-138' ), ( '23-V-51', 'V-51' ), ( '1-H-2', 'H-2' ),
    ( '56-BA-0', None ), ( '1-H-WTR', None ), ( '1-H-D2O', None ),
    # (the only isotope in nature)
    ( '13-AL-27', None ), ( '79-AU-197', None ),
] )
def test_target( target, name ):
    r = record( [ 'EN', 'DATA' ], [ 'EV', 'B' ], [ [ 1.0 ], [ 2.0 ] ],
                reaction = f'({target}(N,TOT),,SIG)' )
    assert exfor_target( r ) == name
