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
import math
import os

import pytest
from ncdatalib import defs, exfor, literature, sitedata
from ncdatalib.errors import DataError

def test_write( tmp_path ):
    matdefs = [ m for m in defs.load_all()
                if m.material in ( 'MgH2_sg136_MagnesiumHydride.ncmat',
                                   'ThO2_sg225_ThoriumDioxide.ncmat' ) ]
    assert len( matdefs ) == 2
    matdefs[1].summary = [ 'One.', 'Two.' ]
    matdefs[1].summary_ncrystal = '4.4.7'
    outdir = tmp_path / 'out'
    sitedata.write( matdefs, outdir )
    index = json.loads( ( outdir / 'index.json' ).read_text() )
    # (summaries of those which have one)
    assert index == { 'materials' : [ m.material for m in matdefs ],
                      'summaries' : { matdefs[1].material : {
                          'paragraphs' : [ 'One.', 'Two.' ],
                          'ncrystal' : '4.4.7' } } }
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
    assert dataset['series'][0]['y'] == pytest.approx(
        [ x / 3 for x in raw[0].y ] )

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
    assert dataset['series'][0]['y'] == pytest.approx(
        [ x / 3 for x in raw[0].y ] )
    assert dataset['series'][0]['x'] == pytest.approx( raw[0].x )
    # (so are the uncertainties)
    assert raw[0].y_err
    assert dataset['series'][0]['y_err'] == pytest.approx(
        [ x / 3 for x in raw[0].y_err ] )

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
    def quantity( self, _record ):
        return 'total_xs'
    def calculated( self, _record ):
        return None
    def target( self, _record ):
        return None

@pytest.mark.parametrize( 'authors, label', [
    ( [ 'A.Author' ], 'A.Author (1999)' ),
    ( [ 'A.Author', 'B.Other' ], 'A.Author et al. (1999)' ),
    ( [], 'Test x (1999)' ),
] )
def test_labels( monkeypatch, authors, label ):
    monkeypatch.setitem( sitedata.sources, 'test', Source( authors ) )
    dataset = sitedata._dataset( 'total_xs',
                                 defs.DataRef( source = 'test', id = 'x' ) )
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

def _record( quantity, series ):
    # Literature data (made up for the tests).
    return { 'id' : 'author2000_x', 'origin' : 'Table 1.',
             'terms' : 'personal-communication',
             'communication' : { 'by' : 'A.Author', 'year' : 2000 },
             'quantity' : quantity, 'series' : [ series ] }

def test_conversions( tmp_path, monkeypatch ):
    monkeypatch.setattr( literature, 'literature_dir', tmp_path )
    path = tmp_path / 'author2000_x.json'
    def ref( **kw ):
        return defs.DataRef( 'literature', 'author2000_x', **kw )
    r = 8.31446261815324
    # Heat capacities: per atom, in units of the Boltzmann constant, with
    # gamma*T subtracted, half the range of gamma in the uncertainties:
    path.write_text( json.dumps( _record( 'heat_capacity', {
        'temperatures_K' : [ 10, 100 ], 'cp_J_per_K_mol' : [ 0.2, 40 ],
        'cp_err_J_per_K_mol' : [ 0, 0.3 ] } ) ) )
    d = sitedata._dataset( 'heat_capacity',
                           ref( divide_by = 2, gamma = ( 0.01, 0.03 ) ) )
    assert d['quantity'] == 'heat_capacity'
    assert d['gamma'] == [ 0.01, 0.03 ]
    s, = d['series']
    assert s['x'] == [ 10, 100 ]
    assert s['y'] == pytest.approx( [ 0, 38 / ( 2 * r ) ] )
    assert s['y_err'] == pytest.approx( [ 0.1 / ( 2 * r ),
                                          ( 0.3**2 + 1 ) ** 0.5 / ( 2 * r ) ] )
    # (without gamma, nor uncertainties, as given)
    path.write_text( json.dumps( _record( 'heat_capacity', {
        'temperatures_K' : [ 10 ], 'cp_J_per_K_mol' : [ r ] } ) ) )
    s, = sitedata._dataset( 'heat_capacity', ref() )['series']
    assert ( s['y'], s['y_err'] ) == ( [ 1 ], None )
    # Entropies alike:
    path.write_text( json.dumps( _record( 'entropy', {
        'temperatures_K' : [ 100 ], 's_J_per_K_mol' : [ 20 ] } ) ) )
    d = sitedata._dataset( 'entropy',
                           ref( divide_by = 2, gamma = ( 0.01, 0.03 ) ) )
    s, = d['series']
    assert s['y'] == pytest.approx( [ 18 / ( 2 * r ) ] )
    assert s['y_err'] == pytest.approx( [ 1 / ( 2 * r ) ] )
    # Debye-Waller factors as mean squared displacements:
    path.write_text( json.dumps( _record( 'debye_waller_b', {
        'temperatures_K' : [ 300 ], 'b_AA2' : [ 0.8 ] } ) ) )
    d = sitedata._dataset( 'msd', ref( element = 'Al' ) )
    assert d['element'] == 'Al'
    assert d['series'][0]['y'] == pytest.approx( [ 0.8 / ( 8 * math.pi**2 ) ] )
    # (but not in plots of other kinds)
    with pytest.raises( DataError, match = 'not shown in plots of kind' ):
        sitedata._dataset( 'heat_capacity', ref() )

def test_calculated_vdos_datafiles( tmp_path, monkeypatch ):
    lit, own, out = tmp_path / 'lit', tmp_path / 'own', tmp_path / 'out'
    lit.mkdir()
    own.mkdir()
    monkeypatch.setattr( literature, 'literature_dir', lit )
    monkeypatch.setattr( sitedata, 'datafiles_dir', own )
    dos = _record( 'dos', { 'energy_meV' : [ 1, 2 ], 'dos' : [ 1, 3 ] } )
    ( lit / 'author2000_x.json' ).write_text( json.dumps(
        dos | { 'calculated' : True } ) )
    other = { k : v for k, v in _record( 'dos', {} ).items()
              if k not in ( 'quantity', 'series' ) }
    ( lit / 'author2000_f.json' ).write_text( json.dumps(
        other | { 'id' : 'author2000_f',
                  'datafile' : { 'lines' : [ 'NCMAT v7' ] } } ) )
    ( own / 'Al_other.ncmat' ).write_text( 'NCMAT v7\n# ours\n' )
    ref = defs.DataRef( 'literature', 'author2000_x', element = 'Al' )
    m = defs.MaterialDef( 'Al_sg225.ncmat', [ defs.PlotDef(
        kind = 'msd', cfg = [ '' ], data = [ ref ], xmin = 1, xmax = 2,
        from_vdos = [ defs.FromVDOS( [ defs.VDOSPart( 'author2000_x',
                                                      'Al' ) ] ) ] ) ],
        datafiles = [
            defs.DataFileDef( 'Ours', 'Why.', file = 'Al_other.ncmat' ),
            defs.DataFileDef( 'Theirs', 'Why not.', literature = 'author2000_f',
                              extra = True ) ] )
    with pytest.raises( DataError, match = 'not shown in plots of kind' ):
        sitedata.write( [ m ], out )
    m.plots[0].kind = 'vdos'
    m.plots[0].data[0] = defs.DataRef( 'literature', 'author2000_x',
                                       element = 'Al', line = True,
                                       line_reason = 'Dense.' )
    sitedata.write( [ m ], out )
    data = json.loads( ( out / 'Al_sg225.ncmat.json' ).read_text() )
    d = data['plots'][0]['datasets'][0]
    assert ( d['calculated'], d['line'] ) == ( 'calculated', True )
    # (a line only for calculated values)
    ( lit / 'author2000_x.json' ).write_text( json.dumps( dos ) )
    with pytest.raises( DataError, match = '"line" is only for calculated' ):
        sitedata.write( [ m ], out )
    m.plots[0].data[0] = ref
    ( lit / 'author2000_x.json' ).write_text( json.dumps(
        dos | { 'calculated' : True } ) )
    sitedata.write( [ m ], out )
    f, = data['plots'][0]['from_vdos']
    assert f['extra'] is False
    part, = f['parts']
    assert ( part['element'], part['calculated'], part['x'], part['y'] ) == (
        'Al', 'calculated', [ 1, 2 ], [ 1, 3 ] )
    assert part['label'] == 'A.Author (2000)'
    ours, theirs = data['datafiles']
    assert ( ours['name'], ours['label'], ours['source'] ) == (
        'datafiles/Al_other.ncmat', 'Ours', None )
    assert theirs['name'] == 'literature/author2000_f.ncmat'
    assert theirs['extra'] and theirs['source']['id'] == 'author2000_f'
    assert ( out / ours['name'] ).read_text() == 'NCMAT v7\n# ours\n'
    assert ( out / theirs['name'] ).read_text() == 'NCMAT v7\n'
    # (removed when no longer used)
    m.datafiles = []
    sitedata.write( [ m ], out )
    assert sorted( p.name for p in out.iterdir() ) == [
        'Al_sg225.ncmat.json', 'index.json' ]

def test_dispersion( tmp_path, monkeypatch ):
    lit, out = tmp_path / 'lit', tmp_path / 'out'
    lit.mkdir()
    monkeypatch.setattr( literature, 'literature_dir', lit )
    record = _record( 'dispersion', { 'direction' : 'Gamma-Z', 'xi' : [ 0 ],
                                      'branch' : 'A1 1',
                                      'frequency_THz' : [ 1 ] } )
    ( lit / 'author2000_x.json' ).write_text( json.dumps( record ) )
    ref = defs.DataRef( 'literature', 'author2000_x', vdos_of_cfg = '' )
    m = defs.MaterialDef( 'Al_sg225.ncmat', [ defs.PlotDef(
        kind = 'dispersion', cfg = [], data = [ ref ],
        directions = [ 'Gamma-Z' ] ) ] )
    # (tied to phonon spectra only if calculated)
    with pytest.raises( DataError, match = 'only for calculated' ):
        sitedata.write( [ m ], out )
    ( lit / 'author2000_x.json' ).write_text( json.dumps(
        record | { 'calculated' : True } ) )
    # (calculated labels of branches only with how they were matched)
    with pytest.raises( DataError, match = '"branch_reason" is needed' ):
        sitedata.write( [ m ], out )
    ref.branch_reason = 'Checked.'
    sitedata.write( [ m ], out )
    p, = json.loads( ( out / 'Al_sg225.ncmat.json' ).read_text() )['plots']
    assert p['directions'] == [ 'Gamma-Z' ]
    d, = p['datasets']
    assert d['vdos_of'] == { 'cfg' : 'stdlib::Al_sg225.ncmat',
                             'datafile' : None }
    s, = d['series']
    assert ( s['direction'], s['branch'] ) == ( 'Gamma-Z', 'A1 1' )
    assert d['branch_reason'] == 'Checked.'
    # (and only there)
    ( lit / 'author2000_x.json' ).write_text( json.dumps( record ) )
    ref.vdos_of_cfg = None
    with pytest.raises( DataError, match = '"branch_reason" is needed' ):
        sitedata.write( [ m ], out )
    ref.branch_reason = ''
    ( lit / 'author2000_x.json' ).write_text( json.dumps(
        record | { 'calculated' : True } ) )
    ref.vdos_of_cfg, ref.branch_reason = '', 'Checked.'
    assert s['y'] == pytest.approx( [ 4.135667697 ] )
    # (all data along the directions, and data along each)
    m.plots[0].directions = [ 'Z-F' ]
    with pytest.raises( DataError, match = 'not in "directions"' ):
        sitedata.write( [ m ], out )
    m.plots[0].directions = [ 'Gamma-Z', 'Z-F' ]
    with pytest.raises( DataError, match = 'no data along "Z-F"' ):
        sitedata.write( [ m ], out )

def test_zone_centre_and_sound_velocities( tmp_path, monkeypatch ):
    lit, out = tmp_path / 'lit', tmp_path / 'out'
    lit.mkdir()
    monkeypatch.setattr( literature, 'literature_dir', lit )
    def write( dataid, quantity, *series ):
        ( lit / f'{dataid}.json' ).write_text( json.dumps(
            _record( quantity, {} ) | { 'id' : dataid,
                                        'series' : list( series ) } ) )
    write( 'author2000_g', 'dispersion',
           { 'direction' : 'Gamma', 'branch' : 'Eg', 'xi' : [ 0 ],
             'wavenumber_invcm' : [ 100 ], 'method' : 'Raman' } )
    write( 'author2000_v', 'sound_velocity',
           { 'direction' : 'Gamma-Z', 'branch' : 'LA',
             'velocity_m_per_s' : 1000, 'method' : 'ultrasound' } )
    plot = defs.PlotDef( kind = 'dispersion', cfg = [], data = [
        defs.DataRef( 'literature', 'author2000_g' ),
        defs.DataRef( 'literature', 'author2000_v' ) ],
                         directions = [ 'Gamma-Z' ],
                         direction_vectors = { 'Gamma-Z' : [ 0, 0, 1 ] } )
    m = defs.MaterialDef( 'Al_sg225.ncmat', [ plot ] )
    sitedata.write( [ m ], out )
    p, = json.loads( ( out / 'Al_sg225.ncmat.json' ).read_text() )['plots']
    assert p['direction_vectors'] == { 'Gamma-Z' : [ 0, 0, 1 ] }
    g, v = ( d['series'][0] for d in p['datasets'] )
    assert ( g['direction'], g['method'], g['x'] ) == ( 'Gamma', 'Raman',
                                                        [ 0 ] )
    assert g['y'] == pytest.approx( [ 12.39842 ] )
    # (hbar v: 6.582e-13 meV s times 1000 m/s is 6.582 meV angstrom)
    assert ( v['direction'], v['branch'], v['x'] ) == ( 'Gamma-Z', 'LA', [] )
    assert v['y'] == pytest.approx( [ 6.582119569 ] )
    for directions, ends, msg in [
            ( [ 'Gamma-Z' ], {}, '"direction_vectors" must give' ),
            ( [ 'Z-Gamma' ], { 'Z-Gamma' : [ 0, 0, 1 ] },
              '"Z-Gamma" must start at the zone centre' ) ]:
        plot.directions, plot.direction_vectors = directions, ends
        write( 'author2000_v', 'sound_velocity',
               { 'direction' : directions[0], 'branch' : 'LA',
                 'velocity_m_per_s' : 1000 } )
        with pytest.raises( DataError, match = msg ):
            sitedata.write( [ m ], out )

def test_uij( tmp_path, monkeypatch ):
    monkeypatch.setattr( literature, 'literature_dir', tmp_path )
    ( tmp_path / 'author2000_x.json' ).write_text( json.dumps( _record(
        'uij', { 'site' : 'F', 'position' : [ 0.3, 0.3, 0 ],
                 'component' : 'U33', 'temperatures_K' : [ 10 ],
                 'uij_AA2' : [ 0.01 ] } ) ) )
    m = defs.MaterialDef( 'Al_sg225.ncmat', [ defs.PlotDef(
        kind = 'uij', cfg = [ '' ], xmin = 1, xmax = 300,
        data = [ defs.DataRef( 'literature', 'author2000_x' ) ] ) ] )
    sitedata.write( [ m ], tmp_path / 'out' )
    p, = json.loads( ( tmp_path / 'out' / 'Al_sg225.ncmat.json'
                       ).read_text() )['plots']
    s, = p['datasets'][0]['series']
    assert ( s['site'], s['position'], s['component'], s['y'] ) == (
        'F', [ 0.3, 0.3, 0 ], 'U33', [ 0.01 ] )

def test_gdos( tmp_path, monkeypatch ):
    # Of all atoms, while other densities of states are of one kind of atom:
    monkeypatch.setattr( literature, 'literature_dir', tmp_path )
    def write( quantity, series ):
        ( tmp_path / 'author2000_x.json' ).write_text( json.dumps( _record(
            quantity, { 'energy_meV' : [ 1, 2 ] } | series ) ) )
    def dataset( element ):
        return sitedata._dataset( 'vdos', defs.DataRef(
            'literature', 'author2000_x', element = element ) )
    write( 'gdos', { 'xs' : 'total', 'fwhm_meV' : [ 1, 0 ],
                     'q_invAA' : [ 0, 0 ], 'gdos' : [ 1, 2 ] } )
    s, = dataset( '' )['series']
    assert s['gdos'] == { 'xs' : 'total', 'fwhm' : [ 1, 0 ], 'q' : [ 0, 0 ] }
    with pytest.raises( DataError, match = 'not for data of "gdos"' ):
        dataset( 'Al' )
    write( 'dos', { 'dos' : [ 1, 2 ] } )
    assert dataset( 'Al' )['series'][0]['gdos'] is None
    with pytest.raises( DataError, match = 'needed for data of "dos"' ):
        dataset( '' )

def test_exfor_dataset( monkeypatch ):
    record = exfor.load( '11782004' )
    d = sitedata._dataset( 'total_xs', defs.DataRef( 'exfor', '11782004' ) )
    assert ( d['calculated'], d['target'] ) == ( None, None )
    # The target if it is an isotope, and values which are not measured:
    reaction, = record['reactions'].values()
    reaction['children'][0].update( target = '56-BA-138', sf9 = 'EVAL' )
    monkeypatch.setattr( exfor, 'load', lambda _id : record )
    d = sitedata._dataset( 'total_xs', defs.DataRef( 'exfor', '11782004' ) )
    assert ( d['calculated'], d['target'] ) == ( 'calculated, EVAL', 'Ba-138' )

def test_calculated_sound_velocity( tmp_path, monkeypatch ):
    # The labels of the branches need no reason:
    monkeypatch.setattr( literature, 'literature_dir', tmp_path )
    ( tmp_path / 'author2000_x.json' ).write_text( json.dumps( _record(
        'sound_velocity', { 'direction' : 'Gamma-Z', 'branch' : 'LA',
                            'velocity_m_per_s' : 1000 } )
        | { 'calculated' : True } ) )
    for reason in ( '', 'Checked.' ):
        ref = defs.DataRef( 'literature', 'author2000_x',
                            branch_reason = reason )
        assert sitedata.data_quantity( 'dispersion', ref ) == 'sound_velocity'

def test_line_increasing( tmp_path, monkeypatch ):
    monkeypatch.setattr( literature, 'literature_dir', tmp_path )
    ( tmp_path / 'author2000_x.json' ).write_text( json.dumps( _record(
        'total_xs', { 'energy_eV' : [ 2, 1 ], 'xs_barn' : [ 1, 1 ] } )
        | { 'calculated' : True } ) )
    ref = defs.DataRef( 'literature', 'author2000_x' )
    assert sitedata.data_quantity( 'total_xs', ref ) == 'total_xs'
    ref.line = True
    with pytest.raises( DataError, match = r'x, series 1: .*increasing' ):
        sitedata.data_quantity( 'total_xs', ref )
