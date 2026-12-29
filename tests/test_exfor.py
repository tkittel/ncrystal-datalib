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

import http.client
import io
import json
import urllib.error
import urllib.request

import pytest
from ncdatalib import download, exfor
from ncdatalib.errors import DataError, DownloadError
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
    assert info['publications'] == [ { 'text' : 'Physical Review 1, 2 (1960)',
                                       'doi' : None, 'note' : '' } ]
    assert info['terms']['id'] == 'CC-BY-4.0'
    assert info['updated'] == '2020-01-02'

def test_publication():
    # The DOI can be in the free text:
    ref = { 'x4_code' : '(J,PR,70,154,1946)', 'doi' : None,
            'free_txt' : [ ' Main reference', '#doi:10.1103/PhysRev.70.154' ] }
    names = { 'journals' : { 'PR' : 'Phys. Rev.' }, 'conferences' : {} }
    assert exfor._publication( ref, names ) == {
        'text' : 'Phys. Rev. 70, 154 (1946)', 'doi' : '10.1103/PhysRev.70.154',
        'note' : 'Main reference' }

def test_upstream( tmp_path, monkeypatch ):
    monkeypatch.setattr( exfor, 'exfor_dir', tmp_path )
    upstream = json.loads( json.dumps( entry ) )
    monkeypatch.setattr( exfor, 'download_entry', lambda _entry : upstream )
    exfor.fetch( [ '12345002' ] )
    assert list( exfor.check_upstream( [ '12345002' ] ) ) == []
    upstream['data_tables']['002']['data']['data'][1][0] = 4.0
    problem, = exfor.check_upstream( [ '12345002' ] )
    assert '12345002 differs from upstream' in str( problem )
    assert 'updated' not in str( problem )
    upstream['last_updated'] = '2021-01-01'
    problem, = exfor.check_upstream( [ '12345002' ] )
    assert 'entry updated 2021-01-01, cache is from 2020-01-02' in str(
        problem )

def test_download_errors( monkeypatch ):
    monkeypatch.setattr( download, '_pause_s', 0 )
    def reply( body ):
        def urlopen( *_args, **_kwargs ):
            if isinstance( body, Exception ):
                raise body
            return io.BytesIO( body )
        monkeypatch.setattr( urllib.request, 'urlopen', urlopen )
    reply( json.dumps( entry ).encode() )
    assert exfor.download_entry( '12345' ) == entry
    for bad in ( b'<html>rate limited</html>', b'{"a":',
                 http.client.IncompleteRead( b'' ), OSError( 'no network' ) ):
        reply( bad )
        with pytest.raises( DownloadError,
                            match = r'Could not download.*12345' ):
            exfor.download_entry( '12345' )
    # (a missing file is not a failure of the network)
    reply( urllib.error.HTTPError( 'x', 404, 'Not Found', None, None ) )
    with pytest.raises( DataError, match = 'No longer available' ) as e:
        exfor.download_entry( '12345' )
    assert not isinstance( e.value, DownloadError )

def test_download_retries( monkeypatch ):
    replies = [ OSError( 'reset' ), b'{"a":', b'{"a":1}' ]
    def urlopen( *_args, **_kwargs ):
        r = replies.pop( 0 )
        if isinstance( r, Exception ):
            raise r
        return io.BytesIO( r )
    monkeypatch.setattr( download, '_pause_s', 0 )
    monkeypatch.setattr( urllib.request, 'urlopen', urlopen )
    assert download.download_json( 'https://example.org/' ) == { 'a' : 1 }

def test_malformed( tmp_path, monkeypatch ):
    bad = { k : v for k, v in entry.items() if k != 'bib_record' }
    with pytest.raises( DataError, match = '12345002: malformed' ):
        exfor.extract( bad, '12345002' )
    monkeypatch.setattr( exfor, 'exfor_dir', tmp_path )
    ( tmp_path / '12345002.json' ).write_text( '{"subentry":' )
    with pytest.raises( DataError, match = r'12345002\.json' ):
        exfor.load( '12345002' )

def test_fetch( tmp_path, monkeypatch, capsys ):
    monkeypatch.setattr( exfor, 'exfor_dir', tmp_path )
    downloads = []
    def download( e ):
        downloads.append( e )
        if e != '12345':
            raise DataError( f'Could not download {e}' )
        return entry
    monkeypatch.setattr( exfor, 'download_entry', download )
    # Nothing is written unless all can be downloaded:
    with pytest.raises( DataError, match = 'Could not download 54321' ):
        exfor.fetch( [ '12345002', '54321002' ] )
    assert list( tmp_path.iterdir() ) == []
    # Each entry is downloaded once:
    downloads.clear()
    with pytest.raises( DataError, match = 'No data table' ):
        exfor.fetch( [ '12345002', '12345003' ] )
    assert downloads == [ '12345' ]
    exfor.fetch( [ '12345002' ] )
    assert [ f.name for f in tmp_path.iterdir() ] == [ '12345002.json' ]
    assert exfor.load( '12345002' ) == exfor.extract( entry, '12345002' )
    assert 'Wrote 12345002.json' in capsys.readouterr().out

def test_upstream_failures( tmp_path, monkeypatch ):
    # Failures are reported with the other problems:
    monkeypatch.setattr( exfor, 'exfor_dir', tmp_path )
    monkeypatch.setattr( exfor, 'download_entry', lambda _entry : entry )
    exfor.fetch( [ '12345002' ] )
    upstream = json.loads( json.dumps( entry ) )
    del upstream['data_tables']['002']
    def download( e ):
        if e == '54321':
            raise DownloadError( 'Could not download 54321' )
        return upstream
    monkeypatch.setattr( exfor, 'download_entry', download )
    ( tmp_path / '54321002.json' ).write_text( '{}' )
    ( tmp_path / '54321003.json' ).write_text( '{}' )
    assert [ ( type( p ), str( p ) )
             for p in exfor.check_upstream( exfor.cached_ids() ) ] == [
        ( DataError, 'No data table in EXFOR subentry 12345002' ),
        ( DownloadError, 'Could not download 54321' ) ]
