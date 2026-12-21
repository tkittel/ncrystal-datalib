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
import os

import pytest
from ncdatalib import defs, exfor, literature, sitedata

def test_write( tmp_path ):
    matdefs = [ m for m in defs.load_all()
                if m.material in ( 'MgH2_sg136_MagnesiumHydride.ncmat',
                                   'ThO2_sg225_ThoriumDioxide.ncmat' ) ]
    assert len( matdefs ) == 2
    outdir = tmp_path / 'out'
    sitedata.write( matdefs, outdir )
    index = json.loads( ( outdir / 'index.json' ).read_text() )
    assert index == { 'materials' : [ m.material for m in matdefs ] }
    assert len( list( outdir.iterdir() ) ) == 3

    # Data from a publication, with a series per temperature:
    data = json.loads( ( outdir / f'{matdefs[0].material}.json' ).read_text() )
    dataset, = data['plots'][0]['datasets']
    src = dataset['source']
    assert src['id'] == 'granada2021_mgh2'
    assert src['library'] == 'literature'
    assert src['updated'] is None
    doi = src['publications'][0]['doi']
    assert src['url'] == f'https://doi.org/{doi}'
    assert src['terms']['id'] == 'CC-BY-SA-4.0'
    assert src['terms']['stated_at'].startswith( 'https://arxiv.org/' )
    assert src['terms']['by'] == 'J.I. Márquez Damián'
    assert dataset['label'] == 'J.R.Granada et al. (2021)'
    assert [ s['temperature'] for s in dataset['series'] ] == [ 20.0, 293.0 ]
    raw = literature.series( literature.load( src['id'] ) )
    assert dataset['series'][0]['xs'] == pytest.approx(
        [ x / 3 for x in raw[0].xs ] )

    # Values are divided by the number of atoms per formula unit:
    data = json.loads( ( outdir / f'{matdefs[1].material}.json' ).read_text() )
    assert data['material'] == matdefs[1].material
    plot = data['plots'][0]
    assert plot['kind'] == 'total_xs'
    assert plot['title'] == ''
    assert plot['cfgs'][0] == f'stdlib::{matdefs[1].material}'
    assert ( plot['xmin'], plot['xmax'] ) == ( 1e-4, 1.0 )
    dataset = plot['datasets'][0]
    assert dataset['divide_by'] == 3
    src = dataset['source']
    assert src['library'] == 'EXFOR'
    assert src['terms']['id'] == 'CC-BY-4.0'
    assert src['publications']
    assert src['url'].startswith( 'https://' )
    assert dataset['label'].startswith( src['authors'][0] )
    raw = exfor.series( exfor.load( src['id'] ) )
    assert len( raw ) == len( dataset['series'] ) == 1
    assert dataset['series'][0]['xs'] == pytest.approx(
        [ x / 3 for x in raw[0].xs ] )
    assert dataset['series'][0]['ekin'] == pytest.approx( raw[0].ekin )
    # (so are the uncertainties)
    assert raw[0].xs_err
    assert dataset['series'][0]['xs_err'] == pytest.approx(
        [ x / 3 for x in raw[0].xs_err ] )

class Source:
    # A source of data with the given authors.
    name = 'Test'
    def __init__( self, authors ):
        self.authors = authors
    def load( self, dataid ):
        return dataid
    def describe( self, _record ):
        return { 'authors' : self.authors, 'year' : '1999' }
    def series( self, _record ):
        return []

@pytest.mark.parametrize( 'authors, label', [
    ( [ 'A.Author' ], 'A.Author (1999)' ),
    ( [ 'A.Author', 'B.Other' ], 'A.Author et al. (1999)' ),
    ( [], 'Test x (1999)' ),
] )
def test_labels( monkeypatch, authors, label ):
    monkeypatch.setitem( sitedata.sources, 'test', Source( authors ) )
    dataset = sitedata._dataset( defs.DataRef( source = 'test', id = 'x' ) )
    assert dataset['label'] == label

def test_rewrite( tmp_path ):
    # Only files whose contents change are written, and others removed:
    matdefs = [ m for m in defs.load_all()
                if m.material in ( 'Al_sg225.ncmat', 'Be_sg194.ncmat' ) ]
    sitedata.write( matdefs, tmp_path )
    ( tmp_path / 'old.json' ).write_text( '{}' )
    ( tmp_path / 'olddir' ).mkdir()
    for f in tmp_path.iterdir():
        os.utime( f, ( 1, 1 ) )
    sitedata.write( matdefs[:1], tmp_path )
    times = { f.name : f.stat().st_mtime for f in tmp_path.iterdir() }
    assert times.pop( 'index.json' ) > 1
    assert times == { 'Al_sg225.ncmat.json' : 1 }

def test_of_build( tmp_path ):
    # Only the materials of a build with only some data files:
    matdefs = defs.load_all()
    info = tmp_path / 'buildinfo.json'
    assert sitedata.of_build( matdefs, info ) == matdefs
    info.write_text( json.dumps( { 'stdlib_only' : None } ) )
    assert sitedata.of_build( matdefs, info ) == matdefs
    only = [ 'Al_sg225.ncmat', 'Be_sg194.ncmat', 'Proposed.ncmat' ]
    info.write_text( json.dumps( { 'stdlib_only' : only } ) )
    kept = sitedata.of_build( matdefs, info )
    assert [ m.material for m in kept ] == only[:2]
