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
    ( 'devel/bin/tool', 'x', False ),
    ( 'CMakeLists.txt', 'x', False ),
    # (files which need none)
    ( 'a.json', '{}', True ),
    ( 'notes.txt', 'x', True ),
    ( 'LICENSE', 'x', True ),
] )
def test_banner_problem( path, text, ok ):
    assert ( repochecks.banner_problem( path, text ) is None ) == ok

@pytest.mark.parametrize( 'text, problem', [
    ( '', None ),
    ( 'a\nb\n', None ),
    ( 'a\n\n', None ),
    ( 'a', 'no newline' ),
    ( 'a\r\n', 'carriage returns' ),
    ( 'a\tb\n', 'tabs' ),
    ( 'a \n', 'spaces at the end' ),
    ( 'a\n\n\n', 'more than one empty line' ),
] )
def test_text_problem( text, problem ):
    p = repochecks.text_problem( text )
    assert ( p is None ) if problem is None else ( problem in p )

def test_files():
    f = repochecks.files()
    assert 'AGENTS.md' in f
    assert not any( 'node_modules/' in e for e in f )

def test_repository_passes():
    # (the checks which need no tools besides Python)
    for name in ( 'licence', 'misc', 'fix' + 'me', 'parse' ):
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
