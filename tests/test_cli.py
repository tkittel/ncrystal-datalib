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
from ncdatalib import cli, defs
from ncdatalib.errors import DataError

class Source:
    # A source of data with the given IDs in its cache, of which those
    # starting with "x" cannot be used.
    name = 'Test'
    def __init__( self, ids ):
        self.ids = ids
    def cached_ids( self ):
        return self.ids
    def load( self, dataid ):
        return dataid
    def series( self, record ):
        if record.startswith( 'x' ):
            raise DataError( f'bad {record}' )
        return []

@pytest.mark.parametrize( 'files, needed, cached, problems', [
    ( [ 'a.toml' ], [ 'a' ], [ 'a' ], [] ),
    ( [ 'a.toml' ], [ 'a', 'b' ], [ 'a' ],
      [ "Test data referred to but missing in 3rdparty/test/: ['b']" ] ),
    ( [ 'a.toml' ], [ 'a' ], [ 'a', 'c' ],
      [ "Test data in 3rdparty/test/ which is not used: ['c']" ] ),
    # All problems are found:
    ( [ 'a.toml' ], [ 'x1', 'x2' ], [ 'x1', 'x2' ], [ 'bad x1', 'bad x2' ] ),
    # (data seems unused if a definition cannot be read, which is not
    # reported then)
    ( [ 'a.toml', 'bad.toml' ], [ 'a' ], [ 'a', 'c' ], [ 'bad.toml' ] ),
] )
def test_check_data( monkeypatch, files, needed, cached, problems ):
    def load_file( f ):
        if f == 'bad.toml':
            raise DataError( f )
        return f
    monkeypatch.setattr( defs, 'files', lambda : files )
    monkeypatch.setattr( defs, 'load_file', load_file )
    monkeypatch.setattr( defs, 'sources', { 'test' : Source( cached ) } )
    monkeypatch.setattr( defs, 'data_ids', lambda *_ : needed )
    # (a temperature which the data set "a" does not have)
    monkeypatch.setattr( defs, 'data_refs', lambda *_ : [
        defs.DataRef( 'test', 'a', temperatures = ( 300.0, ) ) ] )
    used = 'a' in needed and 'a' in cached
    missing = [ 'no series at 300 K in test data a' ] if used else []
    assert cli._check_data() == problems + missing

def test_repository():
    assert cli._check_data() == []
