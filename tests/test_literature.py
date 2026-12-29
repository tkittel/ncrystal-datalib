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
from ncdatalib import literature
from ncdatalib.errors import DataError

good = {
    'id' : 'author2000_al',
    'reference' : { 'authors' : [ 'A.Author', 'B.Author' ],
                    'title' : 'A title',
                    'publication' : 'A Journal 1 (2000) 2-3',
                    'year' : 2000,
                    'doi' : '10.1234/5678' },
    'origin' : 'Values from table 1.',
    'terms' : 'CC-BY-4.0',
    'licence_stated_at' : 'https://example.org/',
    'series' : [ { 'temperature_K' : 77.0,
                   'energy_eV' : [ 0.001, 0.002 ],
                   'xs_barn' : [ 3.0, 2.0 ],
                   'xs_err_barn' : [ 0.1, 0.2 ] },
                 { 'energy_eV' : [ 0.001 ], 'xs_barn' : [ 4 ] } ],
}

@pytest.fixture
def datadir( tmp_path, monkeypatch ):
    monkeypatch.setattr( literature, 'literature_dir', tmp_path )
    return tmp_path

def write( datadir, data ):
    ( datadir / 'author2000_al.json' ).write_text( json.dumps( data ) )

def test_load( datadir ):
    write( datadir, good )
    assert literature.cached_ids() == [ 'author2000_al' ]
    record = literature.load( 'author2000_al' )
    cold, unknown = literature.series( record )
    assert cold.temperature == 77.0
    assert cold.x == [ 0.001, 0.002 ]
    assert cold.y_err == [ 0.1, 0.2 ]
    assert unknown.temperature is None
    assert unknown.y_err is None
    info = literature.describe( record )
    assert info['year'] == '2000'
    assert info['url'] == 'https://doi.org/10.1234/5678'
    assert info['origin'] == 'Values from table 1.'
    assert info['publications'] == [ { 'text' : 'A Journal 1 (2000) 2-3',
                                       'doi' : '10.1234/5678', 'note' : '' } ]
    assert info['terms']['label'] == 'CC BY 4.0'
    assert info['terms']['stated_at'] == 'https://example.org/'
    with pytest.raises( DataError, match = 'No literature data' ):
        literature.load( 'author2001_al' )

def changed( **kwargs ):
    return good | kwargs

def without( key, **kwargs ):
    return { k : v for k, v in changed( **kwargs ).items()
             if k != key and v is not None }

def reference( **kwargs ):
    return changed( reference = good['reference'] | kwargs )

def series( **kwargs ):
    return changed( series = [ good['series'][0] | kwargs ] )

def test_personal_communication( datadir ):
    # Values given by an author need no publication:
    data = without( 'reference', terms = 'personal-communication',
                    licence_stated_at = None,
                    communication = { 'by' : 'A.Author', 'year' : 2026 } )
    write( datadir, data )
    info = literature.describe( literature.load( 'author2000_al' ) )
    assert info['authors'] == [ 'A.Author' ]
    assert info['year'] == '2026'
    assert info['publications'] == []
    assert info['url'] is None
    assert info['terms']['by'] == 'A.Author'
    assert info['terms']['year'] == 2026

def test_communication_with_licence( datadir ):
    # A personal communication can be noted besides a licence:
    write( datadir, changed( communication = { 'by' : 'B.Author',
                                               'year' : 2026 } ) )
    terms = literature.describe( literature.load( 'author2000_al' ) )['terms']
    assert ( terms['id'], terms['by'], terms['year'] ) == ( 'CC-BY-4.0',
                                                           'B.Author', 2026 )

def test_internal_note( datadir ):
    # Notes for developers are accepted, and not passed to the website:
    write( datadir, changed( internal_note = 'x' ) )
    info = literature.describe( literature.load( 'author2000_al' ) )
    assert 'x' not in info.values()

@pytest.mark.parametrize( 'data,msg', [
    ( changed( id = 'other' ), 'name of the file' ),
    ( changed( origin = '' ), '"origin"' ),
    ( changed( terms = None ), '"terms"' ),
    ( changed( terms = 'CC-BY-NC-4.0' ), 'unknown terms "CC-BY-NC-4.0"' ),
    ( changed( licence_stated_at = None ), '"licence_stated_at"' ),
    ( changed( terms = 'publication-values' ), '"licence_stated_at"' ),
    ( changed( communication = { 'by' : 'A.Author' } ), '"year"' ),
    ( without( 'reference', terms = 'publication-values',
               licence_stated_at = None ), 'missing "reference"' ),
    ( without( 'licence_stated_at', terms = 'personal-communication' ),
      '"communication"' ),
    ( without( 'licence_stated_at', terms = 'personal-communication',
               communication = { 'by' : 'A.Author' } ), '"year"' ),
    ( changed( comment = 'x' ), 'unknown keys in file' ),
    ( changed( internal_note = '' ), '"internal_note"' ),
    ( changed( series = [] ), '"series"' ),
    ( reference( authors = 'A.Author' ), '"authors"' ),
    ( reference( year = '2000' ), '"year"' ),
    ( reference( doi = None ), '"doi" or "url"' ),
    ( reference( doi = 'https://doi.org/10.1234/5678' ), 'invalid "doi"' ),
    ( reference( doi = 'doi:10.1234/5678' ), 'invalid "doi"' ),
    ( reference( pages = '2-3' ), 'unknown keys in reference' ),
    ( series( xs_barn = [ 3.0 ] ), '"xs_barn"' ),
    ( series( xs_err_barn = [ 0.1 ] ), '"xs_err_barn"' ),
    ( series( xs_err_barn = [ 0.1, -0.2 ] ), 'series 1: .*"xs_err_barn"' ),
    ( changed( series = [ good['series'][1], { 'energy_eV' : [ 1 ] } ] ),
      'series 2: .*"xs_barn"' ),
    ( changed( series = [ 1 ] ), 'series 1: not a table' ),
    ( series( energy_eV = [ 0.001, 'x' ] ), '"energy_eV"' ),
    ( series( temperature_K = '77' ), '"temperature_K"' ),
    ( series( temperature_K = True ), '"temperature_K"' ),
    ( series( temperature_K = -5 ), '"temperature_K"' ),
    ( series( temperature_K = float( 'nan' ) ), '"temperature_K"' ),
    ( series( energy_eV = [ 0.001, True ] ), '"energy_eV"' ),
    ( series( energy_eV = [ 0.001, -0.002 ] ), '"energy_eV"' ),
    ( series( energy_eV = [ 0.001, 0.0 ] ), '"energy_eV"' ),
    ( series( xs_barn = [ 3.0, float( 'nan' ) ] ), '"xs_barn"' ),
    ( series( xs_barn = [ 3.0, float( 'inf' ) ] ), '"xs_barn"' ),
    ( series( xs_err_barn = [ 0.1, False ] ), '"xs_err_barn"' ),
    ( reference( year = True ), '"year"' ),
    ( series( unit = 'b' ), 'unknown keys in series' ),
    ( changed( quantity = 'xs' ), 'invalid "quantity"' ),
    # (the values of another quantity)
    ( changed( quantity = 'msd' ), '"temperatures_K"' ),
] )
def test_invalid( datadir, data, msg ):
    write( datadir, data )
    with pytest.raises( DataError, match = f'author2000_al.json.*{msg}' ):
        literature.load( 'author2000_al' )

def test_quantities( datadir ):
    # Values against temperatures, in the units of their quantity:
    write( datadir, changed( quantity = 'heat_capacity', series = [
        { 'temperatures_K' : [ 10, 20 ], 'cp_J_per_K_mol' : [ 0.1, 0.8 ],
          'cp_err_J_per_K_mol' : [ 0.01, 0.02 ] } ] ) )
    record = literature.load( 'author2000_al' )
    assert literature.quantity( record ) == 'heat_capacity'
    s, = literature.series( record )
    assert ( s.temperature, s.x, s.y, s.y_err ) == (
        None, [ 10, 20 ], [ 0.1, 0.8 ], [ 0.01, 0.02 ] )
    write( datadir, changed( quantity = 'entropy', series = [
        { 'temperatures_K' : [ 298.15 ], 's_J_per_K_mol' : [ 28.3 ],
          's_err_J_per_K_mol' : [ 0.1 ] } ] ) )
    record = literature.load( 'author2000_al' )
    assert literature.quantity( record ) == 'entropy'
    s, = literature.series( record )
    assert ( s.x, s.y, s.y_err ) == ( [ 298.15 ], [ 28.3 ], [ 0.1 ] )
    # (no temperature of the sample, which is the variable)
    write( datadir, changed( quantity = 'msd', series = [
        { 'temperature_K' : 300, 'temperatures_K' : [ 10 ],
          'msd_AA2' : [ 0.01 ] } ] ) )
    with pytest.raises( DataError, match = 'unknown keys in series' ):
        literature.load( 'author2000_al' )
    write( datadir, changed( quantity = 'dos', series = [
        { 'temperature_K' : 300, 'energy_meV' : [ 1, 2 ],
          'dos' : [ 0, 1 ] } ] ) )
    s, = literature.series( literature.load( 'author2000_al' ) )
    assert ( s.temperature, s.x ) == ( 300, [ 1, 2 ] )
    # (cross sections, where not given)
    write( datadir, good )
    record = literature.load( 'author2000_al' )
    assert literature.quantity( record ) == 'total_xs'

def test_calculated( datadir ):
    write( datadir, good )
    assert literature.calculated( literature.load( 'author2000_al' ) ) is None
    write( datadir, changed( calculated = True ) )
    record = literature.load( 'author2000_al' )
    assert literature.calculated( record ) == 'calculated'
    write( datadir, changed( calculated = 1 ) )
    with pytest.raises( DataError, match = 'invalid "calculated"' ):
        literature.load( 'author2000_al' )

def test_datafile( datadir ):
    data = without( 'series', datafile = { 'lines' : [ 'NCMAT v7', '' ] } )
    write( datadir, data )
    record = literature.load( 'author2000_al' )
    assert literature.quantity( record ) is None
    assert literature.series( record ) == []
    assert literature.datafile( record ) == 'NCMAT v7\n\n'
    for bad, msg in [
            ( data | { 'quantity' : 'dos' }, 'unknown keys in file' ),
            ( data | { 'calculated' : True }, '"calculated" with' ),
            ( data | { 'datafile' : { 'lines' : [] } }, 'invalid "lines"' ),
            ( data | { 'datafile' : { 'lines' : [ 'a\nb' ] } },
              'invalid "lines"' ),
            ( data | { 'datafile' : { 'lines' : [ 'a' ], 'x' : 1 } },
              'unknown keys in datafile' ) ]:
        write( datadir, bad )
        with pytest.raises( DataError, match = msg ):
            literature.load( 'author2000_al' )

def test_dispersion( datadir ):
    gz = { 'direction' : 'Gamma-Z', 'branch' : 'A1 2', 'xi' : [ 0, 0.5 ],
           'energy_meV' : [ 0, 10 ], 'energy_err_meV' : [ 0, 1 ] }
    thz = { 'direction' : 'Gamma-M', 'xi' : [ 0.25 ],
            'frequency_THz' : [ 2 ], 'frequency_err_THz' : [ 0.5 ] }
    write( datadir, changed( quantity = 'dispersion', series = [ gz, thz ] ) )
    a, b = literature.series( literature.load( 'author2000_al' ) )
    assert ( a.direction, a.branch, a.x, a.y, a.y_err ) == (
        'Gamma-Z', 'A1 2', [ 0, 0.5 ], [ 0, 10 ], [ 0, 1 ] )
    assert b.branch is None
    # (frequencies as energies: h = 4.1357 meV/THz)
    assert b.direction == 'Gamma-M'
    assert b.y == pytest.approx( [ 8.2713354 ] )
    assert b.y_err == pytest.approx( [ 2.0678338 ] )
    for bad, msg in [
            ( { k : v for k, v in gz.items() if k != 'direction' },
              'invalid "direction"' ),
            ( gz | { 'xi' : [ -0.1, 0.5 ] }, 'invalid "xi"' ),
            ( gz | { 'branch' : '' }, 'invalid "branch"' ),
            ( gz | { 'frequency_THz' : [ 1, 2 ] }, 'more than one unit' ),
            ( thz | { 'wavenumber_invcm' : [ 1 ] }, 'more than one unit' ),
            ( gz | { 'method' : 'Raman' }, 'only for energies along' ),
            ( { k : v for k, v in thz.items() if k != 'frequency_THz' },
              '"frequency_err_THz" without' ) ]:
        write( datadir, changed( quantity = 'dispersion', series = [ bad ] ) )
        with pytest.raises( DataError, match = msg ):
            literature.load( 'author2000_al' )
    # (modes at the zone centre, as wavenumbers: 0.12398 meV per 1/cm)
    raman = { 'direction' : 'Gamma', 'branch' : 'Eg', 'xi' : [ 0 ],
              'wavenumber_invcm' : [ 100 ], 'method' : 'Raman' }
    write( datadir, changed( quantity = 'dispersion', series = [ raman ] ) )
    c, = literature.series( literature.load( 'author2000_al' ) )
    assert ( c.direction, c.branch, c.method ) == ( 'Gamma', 'Eg', 'Raman' )
    assert c.y == pytest.approx( [ 12.398420 ] )
    for bad, msg in [ ( raman | { 'xi' : [ 0.1 ] }, 'must be 0' ),
                      ( raman | { 'method' : 'X-ray' }, 'invalid "method"' ) ]:
        write( datadir, changed( quantity = 'dispersion', series = [ bad ] ) )
        with pytest.raises( DataError, match = msg ):
            literature.load( 'author2000_al' )
    # (directions only in phonon dispersions)
    write( datadir, changed( quantity = 'dos', series = [
        { 'direction' : 'x', 'energy_meV' : [ 1 ], 'dos' : [ 1 ] } ] ) )
    with pytest.raises( DataError, match = 'unknown keys in series' ):
        literature.load( 'author2000_al' )

def test_sound_velocity( datadir ):
    la = { 'direction' : 'Gamma-Z', 'branch' : 'LA',
           'velocity_m_per_s' : 6800, 'velocity_err_m_per_s' : 50,
           'method' : 'elastic constants' }
    write( datadir, changed( quantity = 'sound_velocity', series = [ la ] ) )
    a, = literature.series( literature.load( 'author2000_al' ) )
    assert ( a.direction, a.branch, a.method, a.x, a.y, a.y_err ) == (
        'Gamma-Z', 'LA', 'elastic constants', [], [ 6800 ], [ 50 ] )
    for bad, msg in [
            ( { k : v for k, v in la.items() if k != 'branch' },
              'invalid "branch"' ),
            ( la | { 'velocity_m_per_s' : [ 6800 ] }, 'invalid "velocity' ),
            ( la | { 'velocity_m_per_s' : -1 }, 'invalid "velocity' ),
            ( la | { 'velocity_err_m_per_s' : -1 }, 'invalid "velocity_err' ),
            ( la | { 'method' : 'Raman' }, 'invalid "method"' ) ]:
        write( datadir, changed( quantity = 'sound_velocity',
                                 series = [ bad ] ) )
        with pytest.raises( DataError, match = msg ):
            literature.load( 'author2000_al' )

def test_uij( datadir ):
    u11 = { 'site' : 'F', 'component' : 'U11', 'temperatures_K' : [ 10, 300 ],
            'uij_AA2' : [ 0.004, 0.009 ] }
    u33 = u11 | { 'component' : 'U33', 'position' : [ 0.3, 0.3, 0 ] }
    write( datadir, changed( quantity = 'uij', series = [ u11, u33 ] ) )
    a, b = literature.series( literature.load( 'author2000_al' ) )
    assert ( a.site, a.component, a.position, a.x, a.y ) == (
        'F', 'U11', None, [ 10, 300 ], [ 0.004, 0.009 ] )
    assert ( b.component, b.position ) == ( 'U33', [ 0.3, 0.3, 0 ] )
    for bad, msg in [
            ( { k : v for k, v in u11.items() if k != 'site' },
              'invalid "site"' ),
            ( u11 | { 'component' : 'U21' }, 'invalid "component"' ),
            ( u11 | { 'position' : [ 0.3, 0.3, 1 ] }, 'invalid "position"' ),
            ( u11 | { 'direction' : 'x' }, 'unknown keys' ) ]:
        write( datadir, changed( quantity = 'uij', series = [ bad ] ) )
        with pytest.raises( DataError, match = msg ):
            literature.load( 'author2000_al' )

def test_dos_increasing( datadir ):
    for energies in ( [ 2, 1 ], [ 1, 1 ] ):
        write( datadir, changed( quantity = 'dos', series = [
            { 'energy_meV' : energies, 'dos' : [ 1, 1 ] } ] ) )
        with pytest.raises( DataError, match = r'series 1: .*increasing' ):
            literature.load( 'author2000_al' )

def test_gdos( datadir ):
    good = { 'xs' : 'total', 'fwhm_meV' : [ 1.5, 0.02 ], 'q_invAA' : [ 4, 0 ],
             'energy_meV' : [ 5, 10 ], 'gdos' : [ 0.1, 0.3 ] }
    write( datadir, changed( quantity = 'gdos', series = [ good ] ) )
    s, = literature.series( literature.load( 'author2000_al' ) )
    assert ( s.x, s.y ) == ( [ 5, 10 ], [ 0.1, 0.3 ] )
    assert s.gdos == { 'xs' : 'total', 'fwhm' : [ 1.5, 0.02 ],
                       'q' : [ 4, 0 ] }
    for change, msg in [ ( { 'xs' : 'coherent' }, 'invalid "xs"' ),
                         ( { 'fwhm_meV' : [ 1 ] }, 'invalid "fwhm_meV"' ),
                         ( { 'q_invAA' : None }, 'invalid "q_invAA"' ),
                         ( { 'energy_meV' : [ 10, 5 ] }, 'increasing' ) ]:
        write( datadir, changed( quantity = 'gdos',
                                 series = [ good | change ] ) )
        with pytest.raises( DataError, match = msg ):
            literature.load( 'author2000_al' )

def test_repeated_keys( datadir ):
    text = json.dumps( good ).replace( '"xs_barn": [4]',
                                       '"xs_barn": [4], "xs_barn": [5]' )
    ( datadir / 'author2000_al.json' ).write_text( text )
    with pytest.raises( DataError, match = r"repeated keys: \['xs_barn'\]" ):
        literature.load( 'author2000_al' )
