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
title = "A title"
comment = "A comment."
xmin = 1e-4
ymax = 50
extra_cfg = ["temp=600K"]

[[plot.data]]
exfor = "11782004"
divide_by = 3
note = "A note."
extra_temperatures = [293, 77.5]

[[plot.data]]
literature = "author2000_al"
extra = true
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
        'stdlib::Al_sg225.ncmat', 'stdlib::Al_sg225.ncmat;temp=77K',
        'Al_sg225.ncmat;bragg=0' ]
    assert plot.title == 'A title'
    assert ( plot.xmin, plot.xmax ) == ( 1e-4, None )
    assert ( plot.ymin, plot.ymax ) == ( None, 50.0 )
    assert plot.extra_cfg == [ 'temp=600K' ]
    assert plot.data == [
        defs.DataRef( 'exfor', '11782004', 3.0, 'A note.',
                      extra_temperatures = ( 293.0, 77.5 ) ),
        defs.DataRef( 'literature', 'author2000_al', extra = True ) ]
    assert plot.data[0].is_extra_temperature( 293.6 )
    assert not plot.data[0].is_extra_temperature( 300 )
    assert not plot.data[0].is_extra_temperature( None )
    assert defs.data_ids( [ m ], 'exfor' ) == [ '11782004' ]
    assert defs.data_ids( [ m ], 'literature' ) == [ 'author2000_al' ]

@pytest.mark.parametrize( 'cfg,full', [
    ( '', 'stdlib::Al_sg225.ncmat' ),
    ( 'temp=77K;bragg=0', 'stdlib::Al_sg225.ncmat;temp=77K;bragg=0' ),
    # (complete cfg-strings start with a data name, which has no "=")
    ( 'Al_sg225.ncmat', 'Al_sg225.ncmat' ),
    ( 'stdlib::Al_sg225.ncmat;temp=77K', 'stdlib::Al_sg225.ncmat;temp=77K' ),
    ( 'gasmix::He/1bar', 'gasmix::He/1bar' ),
    ( 'freegas::He/0.17kgm3;temp=20K', 'freegas::He/0.17kgm3;temp=20K' ),
    ( 'plugins::MyPlugin/foo.laz', 'plugins::MyPlugin/foo.laz' ),
] )
def test_cfgstr( cfg, full ):
    assert defs.MaterialDef( 'Al_sg225.ncmat', [] ).cfgstr( cfg ) == full

@pytest.mark.parametrize( 'old,new,msg', [
    ( 'kind = "total_xs"', 'kind = "nosuchkind"', 'unknown kind' ),
    ( 'kind = "total_xs"', '', 'missing "kind"' ),
    ( 'comment =', 'coment =', 'unknown keys in plot' ),
    ( 'note =', 'nte =', 'unknown keys in data' ),
    ( 'xmin = 1e-4', 'xmin = 1e-4\nxmax = 1e-5', 'less than' ),
    ( 'ymax = 50', 'ymax = 0', 'positive' ),
    ( 'ymax = 50', 'yrange = [1, 50]', 'unknown keys in plot' ),
    ( 'literature = "author2000_al"', 'exfor = "11782005"\nliterature = "a"',
      'exactly one' ),
    ( 'literature = "author2000_al"', 'note = "no source"', 'exactly one' ),
    ( '"author2000_al"', '"Author 2000"', 'Invalid ID' ),
    ( '"11782004"', '"1178200"', 'Invalid EXFOR subentry' ),
    ( 'divide_by = 3', 'divide_by = 0', 'positive' ),
    ( 'divide_by = 3', 'divide_by = true', 'invalid value of "divide_by"' ),
    ( 'divide_by = 3', 'divide_by = nan', 'invalid value of "divide_by"' ),
    ( '[293, 77.5]', '[293, 0]', 'invalid value of "extra_temperatures"' ),
    ( '[293, 77.5]', '[293, "7"]', 'invalid value of "extra_temperatures"' ),
    ( '[293, 77.5]', '[293, 293]', 'repeated value in "extra_temperatures"' ),
    ( 'author2000_al"\nextra = true', 'author2000_al"\nextra = 1',
      'invalid value of "extra"' ),
    ( '["temp=600K"]', '["temp=77K"]', 'repeated' ),
    ( '["temp=600K"]', '[1]', '"extra_cfg" must be' ),
    ( 'title = "A title"', 'title = 1', 'invalid value of "title"' ),
    ( 'xmin = 1e-4', 'xmin = true', 'invalid value of "xmin"' ),
    ( 'ymax = 50', 'ymax = inf', 'invalid value of "ymax"' ),
    ( '"temp=77K"', '""', 'repeated' ),
    ( 'cfg = [', 'cfg = [[', 'line 5' ),
] )
def test_invalid( tmp_path, old, new, msg ):
    assert old in good
    with pytest.raises( DataError, match = msg ) as e:
        load( tmp_path, good.replace( old, new ) )
    assert 'Al_sg225.toml' in str( e.value )

