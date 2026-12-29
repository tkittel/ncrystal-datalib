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

"""Tests of how devel/bin/ncrystal-ci applies patches."""

import importlib.machinery
import importlib.util
import pathlib
import subprocess

import pytest

@pytest.fixture
def ci( tmp_path, monkeypatch ):
    path = ( pathlib.Path( __file__ ).parent.parent / 'devel' / 'bin'
             / 'ncrystal-ci' )
    loader = importlib.machinery.SourceFileLoader( 'ncrystalci', str( path ) )
    monkeypatch.setattr( 'sys.dont_write_bytecode', True )
    mod = importlib.util.module_from_spec(
        importlib.util.spec_from_loader( 'ncrystalci', loader ) )
    loader.exec_module( mod )
    monkeypatch.setattr( mod, 'reporoot', tmp_path )
    return mod

# The versions of a file after each patch: the second builds on the first, and
# the third touches the line next to it.
versions = [ 'a\nb\nc\nd\n', 'a\nB\nc\nd\n', 'a\nBB\nc\nd\n',
             'a\nBB\nC\nd\n' ]

def write_patches( tmp_path ):
    patches = tmp_path / 'wasm' / 'patches'
    patches.mkdir( parents = True )
    work = tmp_path / 'work'
    for i in range( 1, len( versions ) ):
        for side, text in ( ( 'a', versions[i-1] ), ( 'b', versions[i] ) ):
            ( work / side ).mkdir( parents = True, exist_ok = True )
            ( work / side / 'f.txt' ).write_text( text )
        diff = subprocess.run( [ 'git', 'diff', '--no-index', '--no-prefix',
                                 'a/f.txt', 'b/f.txt' ], cwd = work,
                               capture_output = True, text = True,
                               check = False )
        ( patches / f'{i}.patch' ).write_text( diff.stdout )

@pytest.mark.parametrize( 'included', range( len( versions ) ) )
def test_patches( ci, tmp_path, capsys, included ):
    write_patches( tmp_path )
    src, target = tmp_path / 'src', tmp_path / 'build' / 'src'
    src.mkdir()
    ( src / 'f.txt' ).write_text( versions[included] )
    ci.copy_with_patches( src, target )
    assert ( target / 'f.txt' ).read_text() == versions[-1]
    assert ( src / 'f.txt' ).read_text() == versions[included]
    assert [ p.name for p in target.parent.iterdir() ] == [ 'src' ]
    out = capsys.readouterr().out
    assert out.count( 'Already in the sources' ) == included
    assert out.count( 'Applying' ) == len( versions ) - 1 - included

def test_patch_which_does_not_fit( ci, tmp_path ):
    write_patches( tmp_path )
    src = tmp_path / 'src'
    src.mkdir()
    ( src / 'f.txt' ).write_text( 'other\n' )
    with pytest.raises( SystemExit, match = 'neither applies' ):
        ci.copy_with_patches( src, tmp_path / 'build' / 'src' )
