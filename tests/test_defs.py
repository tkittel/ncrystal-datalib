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
from ncdatalib import defs
from ncdatalib.errors import DataError

good = """
[[plot]]
kind = "total_xs"
cfg = ["", "temp=77K", "Al_sg225.ncmat;bragg=0"]
comment = "A comment."
xrange = [1e-4, 1]

[[plot.data]]
exfor = "11782004"
divide_by = 3
note = "A note."
"""

def load( tmp_path, text ):
    path = tmp_path / 'Al_sg225.toml'
    path.write_text( text )
    return defs.load_file( path )

def test_load( tmp_path ):
    m = load( tmp_path, good )
    assert m.material == 'Al_sg225.ncmat'
    plot, = m.plots
    assert [ m.cfgstr( c ) for c in plot.cfg ] == [
        'Al_sg225.ncmat', 'Al_sg225.ncmat;temp=77K', 'Al_sg225.ncmat;bragg=0' ]
    assert plot.xrange == ( 1e-4, 1.0 )
    assert plot.yrange is None
    assert plot.data == [ defs.DataRef( '11782004', 3.0, 'A note.' ) ]
    assert defs.exfor_ids( [ m ] ) == [ '11782004' ]

@pytest.mark.parametrize( 'old,new,msg', [
    ( 'kind = "total_xs"', 'kind = "nosuchkind"', 'unknown kind' ),
    ( 'kind = "total_xs"', '', 'missing "kind"' ),
    ( 'comment =', 'coment =', 'unknown keys in plot' ),
    ( 'note =', 'nte =', 'unknown keys in data' ),
    ( '[1e-4, 1]', '[1, 1e-4]', 'increasing' ),
    ( '"11782004"', '"1178200"', 'Invalid EXFOR subentry' ),
    ( 'divide_by = 3', 'divide_by = 0', 'positive' ),
    ( '"temp=77K"', '""', 'repeated' ),
    ( 'cfg = [', 'cfg = [[', 'line 5' ),
] )
def test_invalid( tmp_path, old, new, msg ):
    assert old in good
    with pytest.raises( DataError, match = msg ) as e:
        load( tmp_path, good.replace( old, new ) )
    assert 'Al_sg225.toml' in str( e.value )
