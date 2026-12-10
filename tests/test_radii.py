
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


import json

import pytest
from ncdatalib import radii
from ncdatalib.errors import DataError

def row( z, symbol, value, unit = 'Q192274' ):
    return { 'z' : { 'value' : str( z ) },
             'symbol' : { 'value' : symbol },
             'value' : { 'value' : str( value ) },
             'unit' : { 'value' : f'http://www.wikidata.org/entity/{unit}' } }

def reply( *rows ):
    return { 'results' : { 'bindings' : list( rows ) } }

def test_extract():
    # Ordered by atomic number, with the mean of several values:
    res = radii.extract( reply( row( 6, 'C', 76 ), row( 1, 'H', 31 ),
                                row( 6, 'C', 73 ), row( 1, 'H', 31 ) ) )
    assert list( res.items() ) == [ ( 'H', 31.0 ), ( 'C', 74.5 ) ]
    with pytest.raises( DataError, match = 'unexpected unit' ):
        radii.extract( reply( row( 1, 'H', 0.31, 'Q81454' ) ) )
    with pytest.raises( DataError, match = 'not unique' ):
        radii.extract( reply( row( 1, 'H', 31 ), row( 2, 'H', 28 ) ) )

def test_file():
    # The file in the repository:
    data = radii.load()
    assert data['unit'] == 'pm'
    assert data['radii']['H'] == 31
    assert len( data['radii'] ) > 100

def test_bad_files( tmp_path, monkeypatch ):
    path = tmp_path / 'radii.json'
    monkeypatch.setattr( radii, 'radii_file', path )
    with pytest.raises( DataError, match = 'Could not read' ):
        radii.load()
    good = { f'{chr(65+i//26)}{chr(97+i%26)}' : 100 for i in range( 95 ) }
    path.write_text( json.dumps( { 'radii' : good } ) )
    assert radii.load()['radii'] == good
    for bad in ( { 'H' : 31 }, good | { 'h' : 31 }, good | { 'H' : 3100 },
                 good | { 'H' : '31' }, good | { 'Hyd' : 31 } ):
        path.write_text( json.dumps( { 'radii' : bad } ) )
        with pytest.raises( DataError ):
            radii.load()

def test_fetch( tmp_path, monkeypatch ):
    path = tmp_path / 'radii.json'
    monkeypatch.setattr( radii, 'radii_file', path )
    path.write_text( 'old' )
    # Bad data is not written:
    for bad in ( reply( row( 1, 'H', 31 ) ), { 'results' : {} },
                 reply( { 'z' : { 'value' : 'x' } } ) ):
        monkeypatch.setattr( radii, 'download', lambda bad = bad : bad )
        with pytest.raises( DataError ):
            radii.fetch()
        assert path.read_text() == 'old'
    rows = [ row( z, f'{chr(65+z//26)}{chr(97+z%26)}', 100 )
             for z in range( 1, 96 ) ]
    monkeypatch.setattr( radii, 'download', lambda : reply( *rows ) )
    radii.fetch()
    assert len( radii.load()['radii'] ) == 95
    assert [ f.name for f in tmp_path.iterdir() ] == [ 'radii.json' ]
