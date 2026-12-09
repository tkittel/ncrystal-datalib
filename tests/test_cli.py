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
    # A source of data with the given IDs in its cache.
    name = 'Test'
    def __init__( self, ids ):
        self.ids = ids
    def cached_ids( self ):
        return self.ids
    def load( self, dataid ):
        return dataid
    def series( self, _record ):
        return []

@pytest.mark.parametrize( 'needed, cached, msg', [
    ( [ 'a' ], [ 'a' ], None ),
    ( [ 'a', 'b' ], [ 'a' ], r"missing in 3rdparty/test/: \['b'\]" ),
    ( [ 'a' ], [ 'a', 'c' ], r"not used: \['c'\]" ),
] )
def test_check_cache( monkeypatch, needed, cached, msg ):
    monkeypatch.setattr( defs, 'load_all', list )
    monkeypatch.setattr( defs, 'sources', { 'test' : Source( cached ) } )
    monkeypatch.setattr( defs, 'data_ids', lambda *_ : needed )
    if msg is None:
        cli._check()
    else:
        with pytest.raises( DataError, match = msg ):
            cli._check()
