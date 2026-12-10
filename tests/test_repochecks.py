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
from ncdatalib import cli, repochecks
from ncdatalib.errors import DataError
from ncdatalib.jsonfmt import strict_loads

def test_banners():
    b = repochecks.banner
    assert b.count( '\n' ) == 19
    assert all( len( line ) == 80 for line in b.splitlines() )
    for other in ( repochecks.banner_hash, repochecks.banner_c ):
        assert [ len( line ) for line in other.splitlines() ] == [ 80 ] * 19
        assert other.splitlines()[6][2:-2] == b.splitlines()[6][2:-2]

@pytest.mark.parametrize( 'path, text, ok', [
    ( 'a.ts', repochecks.banner + 'x', True ),
    ( 'a.ts', '\n' + repochecks.banner, True ),
    ( 'a.ts', 'x\n' + repochecks.banner, False ),
    ( 'a.ts', repochecks.banner.replace( '2026', '2025' ), False ),
    ( 'a.py', repochecks.banner_hash, True ),
    ( 'a.py', repochecks.banner, False ),
    ( 'a.css', repochecks.banner_c, True ),
    ( 'devel/bin/tool', '#!/usr/bin/env python3\n\n'
      + repochecks.banner_hash, True ),
    ( 'devel/bin/tool', '#!/usr/bin/env python3\nx', False ),
    ( 'a.mts', 'x', False ),
    ( 'a.cjs', 'x', False ),
    ( 'a.jsx', repochecks.banner, True ),
    ( 'a.cmake', repochecks.banner_hash, True ),
    ( 'a.cmake', 'x', False ),
    ( 'CMakeLists.txt', 'x', False ),
    # (files which need none)
    ( 'a.json', '{}', True ),
    ( 'notes.txt', 'x', True ),
    ( 'LICENSE', 'x', True ),
    ( 'devel/bin/script', '#!/bin/sh\n', True ),
] )
def test_banner_problem( path, text, ok ):
    assert ( repochecks.banner_problem( path, text ) is None ) == ok

@pytest.mark.parametrize( 'path, text, problem', [
    ( 'a', '', None ),
    ( 'a', 'a\nb\n', None ),
    ( 'a', 'a\n\n', None ),
    ( 'a', 'a', 'no newline' ),
    ( 'a', 'a\r\n', 'carriage returns' ),
    ( 'a', 'a\tb\n', 'tabs' ),
    ( 'a', 'a \n', 'spaces at the end' ),
    ( 'a', 'a\n\n\n', 'more than one empty line' ),
    # (empty lines of context in a patch are a single space)
    ( 'p/a.patch', ' a\n \n+b\n', None ),
    ( 'p/a.patch', ' a\r\n', 'carriage returns' ),
] )
def test_text_problem( path, text, problem ):
    p = repochecks.text_problem( path, text )
    assert ( p is None ) if problem is None else ( problem in p )

def test_files():
    f = repochecks.files()
    assert 'AGENTS.md' in f
    assert not any( 'node_modules/' in e for e in f )

def test_repository_passes():
    # (the checks which need no tools besides Python; work-in-progress
    # notes are allowed, as in the checks of the website build)
    for name in ( 'licence', 'misc', 'parse' ):
        assert repochecks.checks[name]() == []

def test_choice_of_checks( monkeypatch, capsys ):
    ran = []
    def check( name, problems ):
        return lambda: ran.append( name ) or problems
    monkeypatch.setattr( cli, '_checks', lambda: {
        'a': check( 'a', [] ), 'b': check( 'b', [ 'bad' ] ) } )
    cli._check_all( [ 'a' ], False )
    assert ran == [ 'a' ]
    cli._check_all( [ 'b' ], True )
    assert ran == [ 'a', 'a' ]
    with pytest.raises( DataError, match = 'Problems found by: b' ):
        cli._check_all( [], False )
    assert '  bad' in capsys.readouterr().out
    with pytest.raises( DataError, match = 'Unknown checks: c' ):
        cli._check_all( [ 'c' ], False )
    # A check which fails does not stop the others:
    def failing():
        raise DataError( 'not installed' )
    monkeypatch.setattr( cli, '_checks', lambda: {
        'a': failing, 'b': check( 'b', [] ) } )
    with pytest.raises( DataError, match = r'Problems found by: a$' ):
        cli._check_all( [], False )
    assert ran[-1] == 'b'
    assert '  not installed' in capsys.readouterr().out

def test_size_limits( monkeypatch, tmp_path ):
    monkeypatch.setattr( repochecks, 'reporoot', tmp_path )
    monkeypatch.setattr( repochecks, 'files', lambda : [ 'big', 'ok' ] )
    ( tmp_path / 'big' ).write_text( 'x' * 3000 + '\n' )
    ( tmp_path / 'ok' ).write_text( 'x\n' )
    monkeypatch.setattr( repochecks, 'max_size_kb', 1 )
    monkeypatch.setattr( repochecks, 'max_size_kb_of', {} )
    assert repochecks._check_misc() == [ 'big: too large (3 kB)' ]
    monkeypatch.setattr( repochecks, 'max_size_kb_of', { 'big' : 4 } )
    assert repochecks._check_misc() == []
    # Limits which are not needed:
    monkeypatch.setattr( repochecks, 'max_size_kb_of', {
        'big' : 4, 'ok' : 1, 'gone' : 4 } )
    assert repochecks._check_misc() == [
        'ok: limit in max_size_kb_of is not above the default (1 kB)',
        'gone: in max_size_kb_of, but not a file' ]

def test_json_without_nan():
    assert strict_loads( '[1.5, -2]' ) == [ 1.5, -2 ]
    for bad in ( '[NaN]', '{"a": Infinity}', '[-Infinity]' ):
        with pytest.raises( ValueError, match = 'not a number of JSON' ):
            strict_loads( bad )
