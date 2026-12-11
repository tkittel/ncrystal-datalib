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
from ncdatalib import exfordict
from ncdatalib.errors import DataError

names = { 'journals' : { 'PR' : 'Physical Review' },
          'conferences' : { '79KNOX' : 'Conf., Knoxville 1979' } }

@pytest.mark.parametrize( 'code, text', [
    ( '(J,PR,70,154,1946)', 'Physical Review 70, 154 (1946)' ),
    # (years of two digits, with or without month and day)
    ( '(J,PR,73,733,4804)', 'Physical Review 73, 733 (1948)' ),
    ( '(J,PR,73,733,48)', 'Physical Review 73, 733 (1948)' ),
    ( '(J,PR,99,610(B4),550412)', 'Physical Review 99, 610(B4) (1955)' ),
    ( '(J,PR,60,(3),230,7607)', 'Physical Review 60(3), 230 (1976)' ),
    ( '(C,79KNOX,,86,1979)', 'Conf., Knoxville 1979, p. 86 (1979)' ),
    ( '(C,79KNOX,2,86,1979)', 'Conf., Knoxville 1979, vol. 2, p. 86 (1979)' ),
    ( '(C,79KNOX,724,7809)', 'Conf., Knoxville 1979, p. 724 (1978)' ),
    ( '(R,HW-55879,3,5804)', 'Report HW-55879, p. 3 (1958)' ),
    ( '(P,EANDC(E)-140,1971)', 'Progress report EANDC(E)-140 (1971)' ),
    ( '(T,SERPA,1970)', 'Thesis, SERPA (1970)' ),
    ( '(W,EGELSTAFF,,5012)', 'Private communication, EGELSTAFF (1950)' ),
    ( '((P,A-1,20,1970)=(R,B-4,20,1970))',
      'Progress report A-1, p. 20 (1970) = Report B-4, p. 20 (1970)' ),
    # (unknown kinds as they are)
    ( '(B,SOMEBOOK,1,2,1960)', 'B,SOMEBOOK,1,2,1960' ),
] )
def test_text( code, text ):
    assert exfordict.text( code, names ) == text

def test_bad_code():
    with pytest.raises( DataError, match = 'unknown form' ):
        exfordict.text( 'J,PR,1,2,1960', names )

def record( *codes ):
    return { 'bib_record' : { 'references' : [ { 'x4_code' : c }
                                               for c in codes ] } }

upstream = { 'dictionaries' : {
    '5' : { 'codes' : { 'PR' : { 'description' : 'Physical Review ' },
                        'NP' : { 'description' : 'Nuclear Physics' } } },
    '7' : { 'codes' : { '79KNOX' : { 'description' : 'Conf.' } } } } }

def test_extract():
    recs = [ record( '(J,PR,1,2,1960)', '((C,79KNOX,,1,1979)=(R,X-1,1979))' ) ]
    used = exfordict.used_codes( recs )
    assert used == { ( 'journals', 'PR' ), ( 'conferences', '79KNOX' ) }
    assert exfordict.extract( upstream, used ) == {
        'journals' : { 'PR' : 'Physical Review' },
        'conferences' : { '79KNOX' : 'Conf.' } }
    with pytest.raises( DataError, match = '"XX" not in the journals' ):
        exfordict.extract( upstream, { ( 'journals', 'XX' ) } )

def test_check( tmp_path, monkeypatch ):
    path = tmp_path / 'codes.json'
    monkeypatch.setattr( exfordict, 'exfordict_file', path )
    with pytest.raises( DataError, match = 'missing' ):
        exfordict.check( [] )
    monkeypatch.setattr( exfordict, 'download', lambda : upstream )
    exfordict.fetch( [ record( '(J,PR,1,2,1960)' ) ] )
    assert exfordict.check( [ record( '(J,PR,1,2,1960)' ) ] ) == []
    assert exfordict.check_upstream( [ record( '(J,PR,1,2,1960)' ) ] ) == []
    unused, = exfordict.check( [] )
    assert 'not used' in unused
    missing, = exfordict.check( [ record( '(J,PR,1,2,1960)',
                                          '(J,NP,1,2,1960)' ) ] )
    assert 'missing' in missing
