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
import tomllib

import pytest
from ncdatalib import cli, defs, exfor, exfordict, literature, normalise
from ncdatalib.errors import DataError, DownloadError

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
    monkeypatch.setattr( cli, '_check_extra_temperatures', lambda *_ : None )
    monkeypatch.setattr( cli, '_check_quantities', lambda *_ : None )
    monkeypatch.setattr( cli, '_check_shown', lambda *_ : None )
    monkeypatch.setattr( cli, '_check_vdos_and_datafiles', lambda *_ : None )
    monkeypatch.setattr( cli, '_check_datafiles_used', lambda *_ : [] )
    assert cli._check_data() == problems

class Series:
    def __init__( self, temperature ):
        self.temperature, self.gdos = temperature, None

class Shown:
    # A source of data sets "nT", with n series at temperatures T, T+100, ...
    def load( self, dataid ):
        return dataid
    def series( self, record ):
        n, t = int( record[0] ), float( record[1:] )
        return [ Series( t + 100 * i ) for i in range( n ) ]

@pytest.mark.parametrize( 'plot, result', [
    ( 'cfg=["",""]\ndata=[{id="3100"}]', None ),
    ( 'cfg=["",""]\ndata=[{id="5100"}]', 'more than 6' ),
    ( 'cfg=["",""]\ndata=[{id="5100", extra=true}]', None ),
    ( 'cfg=["",""]\ndata=[{id="5100", extra_temperatures=[200]}]', None ),
    ( 'cfg=["",""]\ndata=[{id="5100"}]\nmax_shown=7', None ),
    ( 'cfg=["",""]\ndata=[{id="6100"}]\nmax_shown=7', 'more than 7' ),
] )
def test_check_shown( monkeypatch, plot, result ):
    p = tomllib.loads( plot )
    data = [ defs.DataRef( source = 'test', **d ) for d in p.pop( 'data' ) ]
    for d in data:
        d.extra_temperatures = tuple( d.extra_temperatures )
    matdef = defs.MaterialDef( 'M.ncmat', [ defs.PlotDef(
        kind = 'total_xs', data = data, **p ) ] )
    monkeypatch.setattr( defs, 'sources', { 'test' : Shown() } )
    if isinstance( result, str ):
        with pytest.raises( DataError, match = result ):
            cli._check_shown( matdef )
    else:
        assert cli._check_shown( matdef ) is None

def test_shown_more( monkeypatch ):
    # Data files count for each entry of cfg, densities of states for each
    # curve (one in heat capacities, one per kind of atom in MSDs):
    monkeypatch.setattr( defs, 'sources', { 'test' : Shown() } )
    f = defs.DataFileDef( label = 'a', reason = 'b' )
    vdos = defs.FromVDOS( parts = [ defs.VDOSPart( 'x', 'A' ),
                                    defs.VDOSPart( 'y', 'B' ) ] )
    plot = defs.PlotDef( kind = 'msd', cfg = [ '', 'temp=1K' ],
                         data = [ defs.DataRef( 'test', '1100' ) ],
                         from_vdos = [ vdos ] )
    assert cli._shown( plot ) == 2 + 2 + 1
    assert cli._shown( plot, [ f, f ] ) == 3 * 2 + 2 + 1
    f.extra = vdos.extra = True
    assert cli._shown( plot, [ f ] ) == 2 + 1
    vdos.extra, plot.kind = False, 'heat_capacity'
    assert cli._shown( plot ) == 2 + 1 + 1

def test_shown_uij( monkeypatch ):
    # A curve for each cfg, site and component of the data:
    class Sites:
        def load( self, dataid ):
            return dataid
        def series( self, _record ):
            return [ normalise.Series( None, [ 1 ], [ 1 ], None, site = site,
                                       component = c )
                     for site, c in ( ( 'A', 'U11' ), ( 'A', 'U33' ),
                                      ( 'B', 'U11' ) ) ]
    monkeypatch.setattr( defs, 'sources', { 'test' : Sites() } )
    plot = defs.PlotDef( kind = 'uij', cfg = [ '', 'temp=1K' ],
                         data = [ defs.DataRef( 'test', 'x' ) ] )
    assert cli._shown( plot ) == 2 * 3 + 3

def test_shown_per_atom( monkeypatch ):
    # A curve for each cfg and kind of atom of the data:
    monkeypatch.setattr( defs, 'sources', { 'test' : Shown() } )
    data = [ defs.DataRef( 'test', i, element = e )
             for i, e in ( ( '1100', 'A' ), ( '1200', 'B' ), ( '1300', 'B' ) ) ]
    for kind in ( 'msd', 'vdos' ):
        plot = defs.PlotDef( kind = kind, cfg = [ '', 'temp=1K' ], data = data )
        assert cli._shown( plot ) == 2 * 2 + 3
    # (one curve without data)
    assert cli._shown( defs.PlotDef( kind = 'vdos', cfg = [ '' ],
                                     data = [] ) ) == 1

def test_shown_gdos( monkeypatch ):
    # A curve for each cfg and set of parameters of the data:
    class Weighted:
        def load( self, dataid ):
            return dataid
        def series( self, _record ):
            return [ normalise.Series( None, [ 1 ], [ 1 ], None, gdos = {
                         'xs' : xs, 'fwhm' : [ 1, 0 ], 'q' : [ 0, 0 ] } )
                     for xs in ( 'total', 'total', 'incoherent' ) ]
    monkeypatch.setattr( defs, 'sources', { 'test' : Weighted() } )
    plot = defs.PlotDef( kind = 'vdos', cfg = [ '', 'temp=1K' ],
                         data = [ defs.DataRef( 'test', 'x' ) ] )
    assert cli._shown( plot ) == 2 * 2 + 3

def test_messages_say_where( monkeypatch ):
    monkeypatch.setattr( defs, 'sources', { 'test' : Shown() } )
    ref = defs.DataRef( 'test', '1100', extra_temperatures = ( 500, ) )
    good = defs.PlotDef( kind = 'total_xs', cfg = [ '' ], data = [] )
    bad = defs.PlotDef( kind = 'total_xs', cfg = [ '' ], data = [ ref ] )
    with pytest.raises( DataError, match = r'^M\.ncmat: plot 2: data 1: ' ):
        cli._check_extra_temperatures( defs.MaterialDef( 'M.ncmat',
                                                         [ good, bad ] ) )

def test_fetch_after_interruption( monkeypatch ):
    # The names of the references are written if they are not complete, also
    # when all data is there:
    problems, fetched = [ 'missing' ], []
    monkeypatch.setattr( defs, 'load_all', list )
    monkeypatch.setattr( exfor, 'cached_ids', lambda : [ 'a' ] )
    monkeypatch.setattr( exfor, 'load', lambda i : i )
    monkeypatch.setattr( exfor, 'fetch', lambda _ids : None )
    monkeypatch.setattr( exfordict, 'fetch', fetched.append )
    monkeypatch.setattr( exfordict, 'check', lambda _records : problems )
    cli._fetch( False )
    assert fetched == [ [ 'a' ] ]
    problems.clear()
    cli._fetch( False )
    assert fetched == [ [ 'a' ] ]
    # (the file is not there at all)
    def missing( _records ):
        raise DataError( 'codes.json is missing' )
    monkeypatch.setattr( exfordict, 'check', missing )
    cli._fetch( False )
    assert fetched == [ [ 'a' ], [ 'a' ] ]

@pytest.mark.parametrize( 'differences, failures', [ ( 1, 0 ), ( 0, 1 ),
                                                     ( 1, 1 ), ( 0, 0 ) ] )
def test_upstream( monkeypatch, capsys, differences, failures ):
    def dictionary( _records ):
        if failures:
            raise DownloadError( 'no dictionary' )
        return []
    monkeypatch.setattr( exfor, 'cached_ids', list )
    monkeypatch.setattr( exfor, 'check_upstream', lambda _ids : iter(
        [ DataError( 'a differs' ) ] * differences ) )
    monkeypatch.setattr( exfordict, 'check_upstream', dictionary )
    if not differences and not failures:
        cli._upstream()
        return
    with pytest.raises( DataError ) as e:
        cli._upstream()
    assert ( '1 differences from upstream' in str( e.value ) ) == (
        differences > 0 )
    assert ( '1 downloads failed because of the network' in str( e.value )
             ) == ( failures > 0 )
    out = capsys.readouterr().out
    assert ( 'a differs' in out, 'no dictionary' in out ) == (
        differences > 0, failures > 0 )

def test_vdos_and_datafiles( tmp_path, monkeypatch ):
    monkeypatch.setattr( literature, 'literature_dir', tmp_path )
    monkeypatch.setattr( cli, 'datafiles_dir', tmp_path / 'own' )
    base = { 'origin' : 'Table 1.', 'terms' : 'personal-communication',
             'communication' : { 'by' : 'A.Author', 'year' : 2000 } }
    def write( dataid, **kw ):
        ( tmp_path / f'{dataid}.json' ).write_text( json.dumps(
            base | { 'id' : dataid } | kw ) )
    one = { 'energy_meV' : [ 1 ], 'dos' : [ 1 ] }
    write( 'a', quantity = 'dos', series = [ one ] )
    write( 'b', quantity = 'dos', series = [ one, one ] )
    write( 'c', series = [ { 'energy_eV' : [ 1 ], 'xs_barn' : [ 1 ] } ] )
    write( 'f', datafile = { 'lines' : [ 'NCMAT v7' ] } )
    def matdef( vdos = 'a', lit = 'f', file = '' ):
        return defs.MaterialDef( 'M.ncmat', [ defs.PlotDef(
            kind = 'msd', cfg = [ '' ], data = [], from_vdos = [
                defs.FromVDOS( [ defs.VDOSPart( vdos, 'A' ) ] ) ] ) ],
            [ defs.DataFileDef( 'l', 'r', file = file,
                                literature = '' if file else lit ) ] )
    cli._check_vdos_and_datafiles( matdef() )
    for m, msg in [ ( matdef( vdos = 'c' ), 'not of quantity "dos"' ),
                    ( matdef( vdos = 'b' ), 'more than one series' ),
                    ( matdef( lit = 'a' ), 'a has no data file' ),
                    ( matdef( file = 'x.ncmat' ), 'no data file' ) ]:
        with pytest.raises( DataError, match = msg ):
            cli._check_vdos_and_datafiles( m )
    ( tmp_path / 'own' ).mkdir()
    ( tmp_path / 'own' / 'x.ncmat' ).write_text( 'NCMAT v7\n' )
    ( tmp_path / 'own' / 'y.ncmat' ).write_text( 'NCMAT v7\n' )
    cli._check_vdos_and_datafiles( matdef( file = 'x.ncmat' ) )
    assert cli._check_datafiles_used( [ matdef( file = 'x.ncmat' ) ] ) == [
        'not used in validation/: validation/datafiles/y.ncmat' ]

def test_repository():
    assert cli._check_data() == []
