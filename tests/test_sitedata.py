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

"""Tests using the definitions and the cached data of the repository."""

import json

import pytest
from ncdatalib import defs, exfor, normalise, sitedata

def test_write( tmp_path ):
    matdefs = [ m for m in defs.load_all()
                if m.material in ( 'Al_sg225.ncmat',
                                   'ThO2_sg225_ThoriumDioxide.ncmat' ) ]
    assert len( matdefs ) == 2
    outdir = tmp_path / 'out'
    sitedata.write( matdefs, outdir )
    index = json.loads( ( outdir / 'index.json' ).read_text() )
    assert index == { 'materials' : [ m.material for m in matdefs ] }
    assert len( list( outdir.iterdir() ) ) == 3

    # Values are divided by the number of atoms per formula unit:
    data = json.loads( ( outdir / f'{matdefs[1].material}.json' ).read_text() )
    assert data['material'] == matdefs[1].material
    plot = data['plots'][0]
    assert plot['kind'] == 'total_xs'
    assert plot['cfgs'][0] == matdefs[1].material
    dataset = plot['datasets'][0]
    assert dataset['divide_by'] == 3
    src = dataset['source']
    assert src['library'] == 'EXFOR'
    assert src['url'].startswith( 'https://' )
    assert dataset['label'].startswith( src['authors'][0] )
    raw = normalise.exfor_series( exfor.load( src['id'] ) )
    assert len( raw ) == len( dataset['series'] ) == 1
    assert dataset['series'][0]['xs'] == pytest.approx(
        [ x / 3 for x in raw[0].xs ] )
    assert dataset['series'][0]['ekin'] == pytest.approx( raw[0].ekin )
