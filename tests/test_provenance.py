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
from ncdatalib import provenance
from ncdatalib.errors import DataError

good = {
    'origin' : { 'text' : 'Some data.', 'url' : 'https://example.org/' },
    'terms' : 'CC-BY-4.0',
    'licence_stated_at' : 'https://example.org/licence',
    'internal_note' : 'A note.',
}

@pytest.fixture
def root( tmp_path, monkeypatch ):
    # A 3rdparty/ with all folders, each with a good provenance.json where
    # one is needed.
    monkeypatch.setattr( provenance, 'thirdparty_dir', tmp_path )
    for folder, allowed in provenance.FOLDERS.items():
        ( tmp_path / folder ).mkdir()
        if 'provenance.json' in allowed:
            write( tmp_path, folder, good )
    return tmp_path

def write( root, folder, data ):
    ( root / folder / 'provenance.json' ).write_text( json.dumps( data ) )

def test_good( root ):
    ( root / 'exfor' / '12345002.json' ).write_text( '{}' )
    ( root / 'exfordict' / 'LICENSE' ).write_text( '' )
    ( root / 'literature' / 'author2000_al.json' ).write_text( '{}' )
    assert provenance.check() == []
    assert provenance.load( 'exfor' ) == good

@pytest.mark.parametrize( 'path', [
    'README.md', 'exfor/README.md', 'exfor/1234.json', 'exfordict/x.json',
    'literature/provenance.json', 'literature/Author.json',
    'wikidata/notes.txt' ] )
def test_files_not_allowed( root, path ):
    ( root / path ).write_text( '' )
    folder, _, name = path.rpartition( '/' )
    where = f'3rdparty/{folder}/' if folder else '3rdparty/'
    assert provenance.check() == [ f'not allowed in {where}: {name}' ]

def test_missing( root ):
    ( root / 'wikidata' / 'provenance.json' ).unlink()
    [ problem ] = provenance.check()
    assert problem.startswith( '3rdparty/wikidata/provenance.json:' )

def changed( **kw ):
    return { k : v for k, v in { **good, **kw }.items() if v is not None }

@pytest.mark.parametrize( 'data,msg', [
    ( changed( origin = None ), '"text"' ),
    ( changed( origin = { 'text' : 'x' } ), '"url"' ),
    ( changed( origin = { 'text' : 'x', 'url' : 'y', 'doi' : 'z' } ),
      'unknown keys in origin' ),
    ( changed( terms = 'CC-BY-NC-4.0' ), 'unknown terms "CC-BY-NC-4.0"' ),
    ( changed( licence_stated_at = None ), '"licence_stated_at"' ),
    ( changed( terms = 'publication-values' ), '"licence_stated_at"' ),
    ( changed( internal_note = 1 ), '"internal_note"' ),
    ( changed( basis = 'CC-BY-4.0' ), 'unknown keys in file' ),
] )
def test_bad( root, data, msg ):
    write( root, 'exfor', data )
    with pytest.raises( DataError, match = msg ):
        provenance.load( 'exfor' )
