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
from ncdatalib import exfor
from ncdatalib.errors import DataError
from ncdatalib.jsonfmt import format_json

entry = {
    'entry' : '12345',
    'last_updated' : '2020-01-02',
    'number_of_revisions' : 3,
    'histories' : [ 'not kept' ],
    'bib_record' : { 'title' : 'A title', 'authors' : [ { 'name' : 'A.B' } ],
                     'references' : [ { 'x4_code' : '(J,PR,1,2,1960)',
                                        'publication_year' : '1960' } ],
                     'facilities' : 'not kept' },
    'reactions' : { '002' : { '0' : { 'x4_code' : '(N,TOT)' } },
                    '003' : { '0' : { 'x4_code' : '(N,EL)' } } },
    'data_tables' : {
        '001' : { 'common' : { 'heads' : [ 'TEMP' ], 'units' : [ 'K' ],
                               'data' : [ [ 300.0 ] ] } },
        '002' : { 'common' : None,
                  'data' : { 'heads' : [ 'EN', 'DATA' ],
                             'units' : [ 'EV', 'B' ],
                             'data' : [ [ 1.0, 2.0 ], [ 3.0, None ] ] } },
        '003' : { 'common' : None, 'data' : None },
    },
}

def test_extract():
    rec = exfor.extract( entry, '12345002' )
    assert rec['subentry'] == '12345002'
    assert rec['entry_last_updated'] == '2020-01-02'
    assert rec['bib_record'] == { k : entry['bib_record'][k]
                                  for k in ( 'title', 'authors',
                                             'references' ) }
    assert rec['reactions'] == entry['reactions']['002']
    assert rec['entry_common'] == entry['data_tables']['001']['common']
    assert rec['data'] == entry['data_tables']['002']['data']
    for missing in ( '12345003', '12345004' ):
        with pytest.raises( DataError, match = 'No data table' ):
            exfor.extract( entry, missing )

def test_format():
    # The cache format is JSON, with each column of a table on one line:
    rec = exfor.extract( entry, '12345002' )
    text = format_json( rec )
    assert json.loads( text ) == rec
    assert '  "data": [\n   [1.0, 2.0],\n   [3.0, null]\n  ]' in text

def test_ids():
    exfor.check_id( 'C0123004' )
    for bad in ( '1234500', '123450021', '12345 02', 'c0123004' ):
        with pytest.raises( DataError ):
            exfor.check_id( bad )
    assert exfor.browse_url( '12345002' ).endswith( '/json/123/12345.json' )

def test_describe():
    info = exfor.describe( exfor.extract( entry, '12345002' ) )
    assert info['library'] == 'EXFOR'
    assert info['id'] == '12345002'
    assert info['authors'] == [ 'A.B' ]
    assert info['year'] == '1960'
    assert info['reference'] == 'J,PR,1,2,1960'
    assert info['updated'] == '2020-01-02'

def test_upstream( tmp_path, monkeypatch ):
    monkeypatch.setattr( exfor, 'exfor_dir', tmp_path )
    upstream = json.loads( json.dumps( entry ) )
    monkeypatch.setattr( exfor, 'download_entry', lambda _entry : upstream )
    exfor.fetch( [ '12345002' ] )
    assert exfor.check_upstream( [ '12345002' ] ) == []
    upstream['data_tables']['002']['data']['data'][1][0] = 4.0
    problem, = exfor.check_upstream( [ '12345002' ] )
    assert '12345002 differs from upstream' in problem
    assert 'updated' not in problem
    upstream['last_updated'] = '2021-01-01'
    problem, = exfor.check_upstream( [ '12345002' ] )
    assert 'entry updated 2021-01-01, cache is from 2020-01-02' in problem
