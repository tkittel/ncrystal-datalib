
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

"""Tests of wasm/build.py, mostly of how it reads and checks plugins (the
module as a whole is tested by the tests of the website, which use it)."""

import importlib.util
import pathlib
import shutil
import subprocess
import time

import pytest

@pytest.fixture(scope='module')
def build():
    # (not a module which can be imported, and it needs PyYAML)
    pytest.importorskip('yaml')
    path = pathlib.Path(__file__).parent.parent / 'wasm' / 'build.py'
    spec = importlib.util.spec_from_file_location( 'wasmbuild', path )
    mod = importlib.util.module_from_spec( spec )
    spec.loader.exec_module( mod )
    return mod

database = """
#A comment.

WithCode:
  github_repo_key: "someone/ncplugin-WithCode"
  description: |
    A plugin with
    code.

    See https://example.org/doc.

DataOnly:
  is_on_pypi: true
  github_repo_key: "someone/extras"
  repo_subdir: "pypkgs/ncrystal-plugin-DataOnly"
  description: |
    Data files.
"""

ncmat = """NCMAT v7
# A material.
#
#   With details.
@DENSITY
  1 g_per_cm3
# Not a comment at the top.
"""

def write( path, text = '' ):
    path.parent.mkdir( parents = True, exist_ok = True )
    path.write_text( text )

def plugins( build, tmp_path ):
    write( tmp_path / 'devel' / 'plugin_database.yml', database )
    return build.read_plugin_database( tmp_path )

def test_database( build, tmp_path ):
    code, data = plugins( build, tmp_path )
    assert code.name == 'WithCode'
    assert code.repo == 'https://github.com/someone/ncplugin-WithCode'
    assert code.subdir is None
    assert code.description == ( 'A plugin with code.\n\n'
                                 'See https://example.org/doc.' )
    assert data.name == 'DataOnly'
    assert data.subdir == 'pypkgs/ncrystal-plugin-DataOnly'
    assert data.description == 'Data files.'

def test_plugin_with_code( build, tmp_path ):
    p = plugins( build, tmp_path )[0]
    p.dir = tmp_path / 'withcode'
    write( p.dir / 'ncplugin_name.txt', 'WithCode\n' )
    write( p.dir / 'src' / 'NCPluginBoilerPlate.cc' )
    write( p.dir / 'data' / 'b.ncmat', ncmat )
    write( p.dir / 'data' / 'a.ncmat', ncmat )
    write( p.dir / 'data' / 'notes.txt' )
    build.inspect_plugin( p )
    assert p.problem is None
    assert p.code
    assert [ f.name for f in p.files ] == [ 'a.ncmat', 'b.ncmat' ]
    info = p.info()
    assert info['code'] is True
    assert info['problem'] is None
    assert info['files'][0] == { 'name' : 'a.ncmat', 'size' : len(ncmat),
                                 'comments' : [ ' A material.', '',
                                                '   With details.' ] }
    # Another kind of data files can be named in the CMake file:
    write( p.dir / 'CMakeLists.txt',
           'set( ncplugin_data_file_pattern "data/*.txt" )\n' )
    build.inspect_plugin( p )
    assert [ f.name for f in p.files ] == [ 'notes.txt' ]
    assert p.info()['files'][0]['comments'] == []

def test_plugin_with_data_only( build, tmp_path ):
    p = plugins( build, tmp_path )[1]
    p.dir = tmp_path / 'dataonly'
    pkg = p.dir / 'src' / 'ncrystal_plugin_DataOnly'
    write( pkg / '__init__.py' )
    write( pkg / 'data' / 'a.ncmat', ncmat )
    write( pkg / 'data' / '.hidden' )
    write( pkg / 'data' / 'a name with spaces.ncmat', ncmat )
    build.inspect_plugin( p )
    assert p.problem is None
    assert not p.code
    assert [ f.name for f in p.files ] == [ 'a.ncmat' ]

def test_plugins_left_out( build, tmp_path ):
    code, data = plugins( build, tmp_path )
    # A plugin under another name than in the database:
    code.dir = tmp_path / 'withcode'
    write( code.dir / 'ncplugin_name.txt', 'Other\n' )
    write( code.dir / 'data' / 'a.ncmat', ncmat )
    build.inspect_plugin( code )
    assert 'name differs' in code.problem
    # ... and one which is laid out in a way of its own:
    data.dir = tmp_path / 'dataonly'
    write( data.dir / 'README.md' )
    build.inspect_plugin( data )
    assert 'layout' in data.problem
    # What is left out has nothing to offer, but tells why:
    for p in ( code, data ):
        info = p.info()
        assert info['problem'] == p.problem
        assert not info['code']
        assert info['files'] == []
        assert not info['licence']

def test_entries_which_make_no_sense( build, tmp_path ):
    write( tmp_path / 'devel' / 'plugin_database.yml', """
Bad-Name:
  github_repo_key: "someone/some"
NoRepo:
  description: Something.
BadRepo:
  github_repo_key: "someone/some/../../other"
DotsAsName:
  github_repo_key: "someone/.."
DotAsName:
  github_repo_key: "someone/."
DotsAsOwner:
  github_repo_key: "../some"
Outside:
  github_repo_key: "someone/some"
  repo_subdir: "../elsewhere"
JustText: some text
Fine:
  github_repo_key: "someone/some"
  repo_subdir: /a/b/
""" )
    found = { p.name : p for p in build.read_plugin_database( tmp_path ) }
    assert 'name' in found['Bad-Name'].problem
    for name in ( 'NoRepo', 'BadRepo', 'DotsAsName', 'DotAsName',
                  'DotsAsOwner', 'Outside', 'JustText' ):
        assert 'does not tell where' in found[name].problem
    assert found['Fine'].problem is None
    assert found['Fine'].subdir == 'a/b'
    assert found['Fine'].description == ''
    # They are not fetched:
    build.fetch_plugins( [ p for p in found.values() if p.problem ],
                         tmp_path, None, None, tmp_path / 'fetched' )
    assert not ( tmp_path / 'fetched' ).exists()

def test_no_database( build, tmp_path, capsys ):
    assert build.read_plugin_database( tmp_path ) == []
    assert 'No plugins' in capsys.readouterr().out
    for text in ( '- a\n- list\n', 'a: [unclosed\n', '' ):
        write( tmp_path / 'devel' / 'plugin_database.yml', text )
        assert build.read_plugin_database( tmp_path ) == []

def test_plugin_without_code_or_data( build, tmp_path ):
    code, data = plugins( build, tmp_path )
    # Named as one with code, but with data files only:
    code.dir = tmp_path / 'withcode'
    write( code.dir / 'ncplugin_name.txt', 'WithCode' )
    write( code.dir / 'data' / 'a.ncmat', ncmat )
    build.inspect_plugin( code )
    assert code.problem is None
    assert not code.code
    assert len( code.files ) == 1
    # Files from outside the plugin are not taken:
    write( tmp_path / 'other.ncmat', ncmat )
    write( code.dir / 'CMakeLists.txt',
           'set( ncplugin_data_file_pattern "../*.ncmat" )\n' )
    build.inspect_plugin( code )
    assert 'neither code nor data' in code.problem
    data.dir = tmp_path / 'dataonly'
    write( data.dir / 'src' / 'ncrystal_plugin_DataOnly' / 'data' / 'x.py' )
    build.inspect_plugin( data )
    assert 'neither code nor data' in data.problem

def test_failing( build ):
    # None if all work together, else those which fail when added in turn:
    tried = []
    def problem_of( names ):
        tried.append( list(names) )
        bad = 'b' in names or { 'c', 'd' } <= set( names )
        return f'{names[-1]} is bad' if bad else None
    assert build.failing( [ 'a', 'c' ], problem_of ) == {}
    assert tried == [ [ 'a', 'c' ] ]
    assert build.failing( list('abcde'), problem_of ) == {
        'b' : 'b is bad', 'd' : 'd is bad' }
    tried.clear()
    assert build.failing( [ 'b' ], problem_of ) == { 'b' : 'b is bad' }
    assert tried == [ [ 'b' ] ]
    # Nothing more is tried once the time is up:
    out = build.failing( [ 'a', 'b' ], problem_of, time.monotonic() - 1 )
    assert list( out ) == [ 'a', 'b' ]
    assert 'time for all plugins' in out['a']

def test_run_with_timeout( build, tmp_path ):
    # What the command started is stopped with it:
    start = time.monotonic()
    with pytest.raises( subprocess.TimeoutExpired ):
        build.run( 'sh', '-c', '(sleep 2; touch late) & wait',
                   cwd = tmp_path, timeout = 0.5 )
    assert time.monotonic() - start < 1.8
    time.sleep( 2 )
    assert not ( tmp_path / 'late' ).exists()
    build.run( 'true', timeout = 10 )
    with pytest.raises( subprocess.CalledProcessError ):
        build.run( 'false', timeout = 10 )

def fake_build( build, monkeypatch, tmp_path, problems, js = None ):
    # build_module with nothing really built: problems has those told by
    # starts, by option and plugin, and js the JavaScript added by plugins.
    linked, tried = [], []
    def configure( _src, blddir, *args ):
        names = args[-1].split('=',1)[1].split(';')
        linked[:] = [ n for n in names if n ]
        write( blddir / 'ncrystal.mjs', 'f();' + ''.join(
            ( js or {} ).get( n, '' ) for n in linked ) )
    def starts( _blddir, plugins, option = '--test', **_ ):
        tried.append( ( option, [ p.name for p in plugins ] ) )
        return next( ( problems[ ( option, n ) ]
                       for n in [ None, *( p.name for p in plugins ) ]
                       if ( option, n ) in problems ), None )
    monkeypatch.setattr( build, 'cmake_configure', configure )
    monkeypatch.setattr( build, 'builds', lambda *_, **__: True )
    monkeypatch.setattr( build, 'starts', starts )
    plugins = [ build.Plugin( n, { 'github_repo_key': 'someone/x' } )
                for n in ( 'A', 'B', 'C', 'Data' ) ]
    for p in plugins:
        p.code = p.name != 'Data'
    build.build_module( plugins, tmp_path, 1, tmp_path )
    return { p.name : p.problem for p in plugins }, linked, tried

_start = '--start=Al_sg225.ncmat'

def test_build_module( build, tmp_path, monkeypatch ):
    found, linked, tried = fake_build(
        build, monkeypatch, tmp_path,
        { ( _start, 'A' ) : 'broken', ( '--test', 'C' ) : 'slow' } )
    assert found['A'] == 'Its code does not start in the web module: broken'
    assert found['C'].endswith( 'do not pass in the web module: slow' )
    assert found['B'] is None and found['Data'] is None
    assert linked == [ 'B' ]
    # (first without plugins, and those which passed are tested only once)
    assert tried[0] == ( _start, [] )
    assert tried.count( ( '--test', [ 'B' ] ) ) == 1

def test_plugins_changing_javascript( build, tmp_path, monkeypatch ):
    found, linked, _ = fake_build( build, monkeypatch, tmp_path, {},
                                   js = { 'B' : 'alert(1);' } )
    assert 'JavaScript' in found['B']
    assert linked == [ 'A', 'C' ]

def test_module_which_does_not_start( build, tmp_path, monkeypatch ):
    # (the plugins are not to blame)
    with pytest.raises( SystemExit, match = r'without plugins.*: broken' ):
        fake_build( build, monkeypatch, tmp_path,
                    { ( _start, None ) : 'broken' } )

def commit( repo, **files ):
    git = [ 'git', '-c', 'user.name=x', '-c', 'user.email=x@example.org' ]
    if not ( repo / '.git' ).exists():
        subprocess.run( [ *git, 'init', '-q', repo ], check = True )
    for name, text in files.items():
        write( repo / name, text )
    subprocess.run( [ *git, 'add', '.' ], cwd = repo, check = True )
    subprocess.run( [ *git, 'commit', '-q', '-m', 'x' ], cwd = repo,
                    check = True )

def make_patches( build, monkeypatch, tmp_path, *texts ):
    # Patches which each take file f from one text to the next. Gives the
    # sources with all of them.
    repo = tmp_path / 'src'
    commit( repo, f = texts[0] )
    for i, text in enumerate( texts[1:] ):
        write( repo / 'f', text )
        write( tmp_path / 'wasm' / 'patches' / f'{i+1}.patch', subprocess.run(
            [ 'git', 'diff' ], cwd = repo, check = True,
            capture_output = True, text = True ).stdout )
        commit( repo )
    monkeypatch.setattr( build, 'wasmdir', tmp_path / 'wasm' )
    return repo

def test_patches( build, tmp_path, monkeypatch ):
    # (which change the same and neighbouring lines)
    texts = [ 'a\nb\nc\n', 'a\nB\nc\n', 'a\nBB\nc\n', 'a\nBB\nC\n' ]
    src = make_patches( build, monkeypatch, tmp_path, *texts )
    build.check_patches_applied( src )
    assert ( src / 'f' ).read_text() == texts[-1]
    # Those which are missing are named, in the order to apply them:
    write( src / 'f', texts[1] )
    with pytest.raises( SystemExit ) as e:
        build.check_patches_applied( src )
    assert 'include 2.patch, 3.patch.' in str( e.value )
    write( src / 'f', texts[0] )
    build.apply_patches( src )
    assert ( src / 'f' ).read_text() == texts[-1]
    with pytest.raises( SystemExit, match = r'1\.patch does not apply' ):
        build.apply_patches( src )

def test_fetch_ncrystal( build, tmp_path, monkeypatch ):
    commit( tmp_path / 'repo', f = 'text' )
    build.fetch_ncrystal( str( tmp_path / 'repo' ), 'HEAD', tmp_path / 'out' )
    assert ( tmp_path / 'out' / 'f' ).read_text() == 'text'
    waits = []
    monkeypatch.setattr( build.time, 'sleep', waits.append )
    with pytest.raises( SystemExit, match = r'nosuch.*not be fetched' ):
        build.fetch_ncrystal( str( tmp_path / 'repo' ), 'nosuch',
                              tmp_path / 'out' )
    assert len( waits ) == 2

def test_hash_of_sources( build, tmp_path ):
    write( tmp_path / 'ncrystal_core' / 'src' / 'a.cc', 'a' )
    write( tmp_path / 'data' / 'a.ncmat', 'a' )
    first = build.hash_of_sources( tmp_path )
    # (examples are not part of the library)
    write( tmp_path / 'examples' / 'plugin' / 'a.cc', 'a' )
    assert build.hash_of_sources( tmp_path ) == first
    write( tmp_path / 'data' / 'a.ncmat', 'b' )
    second = build.hash_of_sources( tmp_path )
    write( tmp_path / 'ncrystal_core' / 'src' / 'b.cc' )
    assert len( { first, second, build.hash_of_sources( tmp_path ) } ) == 3

def test_data_and_licence_for_the_website( build, tmp_path ):
    code, data = plugins( build, tmp_path )
    code.dir = tmp_path / 'withcode'
    write( code.dir / 'ncplugin_name.txt', 'WithCode' )
    write( code.dir / 'data' / 'a.ncmat', ncmat )
    write( code.dir / 'LICENSE', 'A licence.' )
    build.inspect_plugin( code )
    data.problem = 'Its sources could not be fetched'
    out = tmp_path / 'out'
    write( out / 'Old' / 'old.ncmat' )
    build.write_plugin_data( [ code, data ], out )
    found = sorted( str(f.relative_to(out)) for f in out.rglob('*')
                    if f.is_file() )
    assert found == [ 'WithCode/LICENSE', 'WithCode/a.ncmat' ]
    assert code.info()['licence'] is True

def test_trying_out_plugins( build, tmp_path, monkeypatch ):
    p = build.Plugin( 'WithCode', { 'github_repo_key': 'someone/x',
                                    'description': 'Text.' } )
    p.files = [ tmp_path / 'data' / 'a.ncmat' ]
    cmds, files = [], []
    def fakerun( cmd, timeout, **_ ):
        cmds.append( cmd )
        files.append( build.json.loads( pathlib.Path( cmd[3] ).read_text() ) )
        if timeout < 35:
            raise build.subprocess.TimeoutExpired( cmd, timeout )
        return build.subprocess.CompletedProcess(
            cmd, 1 if '--test' in cmd else 0,
            stderr = 'Something.\ncheckplugins: A test failed: why\n' )
    monkeypatch.setenv( 'EMSDK_NODE', 'node' )
    monkeypatch.setattr( build.subprocess, 'run', fakerun )
    assert build.starts( tmp_path, [ p ], _start ) is None
    assert build.starts( tmp_path, [ p ] ) == 'A test failed: why'
    # (with 10 s more for each data file)
    assert build.starts( tmp_path, [ p ],
                         timeout = 20 ) == 'it takes over 30 s'
    # (unless the time for all plugins ends before)
    for left in ( 5, -5 ):
        assert build.starts( tmp_path, [ p ], deadline = time.monotonic()
                             + left ) == build._no_time_left
    assert len( cmds ) == 4
    assert cmds[0][-1] == 'WithCode'
    assert cmds[1][-2:] == [ '--test', 'WithCode' ]
    assert files[0] == { 'WithCode': { 'code': False,
                                       'files': { 'a.ncmat':
                                                  str( p.files[0] ) } } }
    # (the files telling the data files are gone afterwards)
    assert not list( tmp_path.glob('*.json') )

# (the Apache 2.0 licence, which is accepted)
apache = ( pathlib.Path(__file__).parent.parent / 'LICENSE' ).read_text()

def test_licence_of( build, tmp_path ):
    f = tmp_path / 'LICENSE'
    assert build.licence_of( f ) is None
    write( f, apache )
    assert build.licence_of( f ) == 'Apache-2.0'
    # (whitespace does not matter, but anything else does)
    write( f, '\n' + apache.replace( '   ', ' \n' ) )
    assert build.licence_of( f ) == 'Apache-2.0'
    # (nor do copyright statements)
    write( f, 'Copyright (c) 2026 Someone\n' + apache.replace(
        'Copyright [yyyy]', 'Copyright 2025' ) )
    assert build.licence_of( f ) == 'Apache-2.0'
    for text in ( apache + '\nNot for commercial use.', 'MIT\n' ):
        write( f, text )
        assert build.licence_of( f ) is None

def test_plugins_without_accepted_licence( build, tmp_path ):
    # (plugins in NCrystal itself are not fetched)
    write( tmp_path / 'devel' / 'plugin_database.yml', """
Open:
  github_repo_key: "mctools/ncrystal"
  repo_subdir: "examples/open"
Closed:
  github_repo_key: "mctools/ncrystal"
  repo_subdir: "examples/closed"
Unlicensed:
  github_repo_key: "mctools/ncrystal"
  repo_subdir: "examples/unlicensed"
Wrong:
  github_repo_key: "mctools/ncrystal"
  spdx_license: "MIT"
  repo_subdir: "examples/wrong"
Right:
  github_repo_key: "mctools/ncrystal"
  spdx_license: "Apache-2.0"
  repo_subdir: "examples/right"
NeedsClosed:
  github_repo_key: "mctools/ncrystal"
  repo_subdir: "examples/needsclosed"
  depends_on_plugins: [ "Closed" ]
""" )
    found = { p.name : p for p in build.read_plugin_database( tmp_path ) }
    for name, text in ( ( 'Open', apache ), ( 'Closed', 'Noncommercial.' ),
                        ( 'Unlicensed', None ), ( 'NeedsClosed', apache ),
                        ( 'Wrong', apache ), ( 'Right', apache ) ):
        d = tmp_path / 'examples' / name.lower()
        write( d / 'ncplugin_name.txt', name )
        write( d / 'data' / 'a.ncmat', ncmat )
        if text:
            write( d / 'LICENSE', text )
    plugins = list( found.values() )
    build.fetch_plugins( plugins, tmp_path, None, None, tmp_path / 'f' )
    build.leave_out_unmet( plugins )
    assert found['Open'].problem is None
    assert found['Right'].problem is None
    assert 'not MIT, as the plugin database' in found['Wrong'].problem
    for name in ( 'Closed', 'Unlicensed' ):
        assert 'licence is not among' in found[name].problem
    assert 'Closed' in found['NeedsClosed'].problem
    build.write_plugin_data( plugins, tmp_path / 'out' )
    assert sorted( p.name for p in ( tmp_path / 'out' ).iterdir() ) == [
        'Open', 'Right' ]
    assert ( tmp_path / 'out' / 'Open' / 'LICENSE' ).read_text() == apache

def test_plugins_with_too_large_files( build, tmp_path, monkeypatch ):
    write( tmp_path / 'devel' / 'plugin_database.yml', """
Large:
  github_repo_key: "mctools/ncrystal"
  repo_subdir: "examples/large"
""" )
    d = tmp_path / 'examples' / 'large'
    write( d / 'ncplugin_name.txt', 'Large' )
    write( d / 'data' / 'a.ncmat', ncmat )
    write( d / 'LICENSE', apache )
    p, = build.read_plugin_database( tmp_path )
    monkeypatch.setattr( build, '_max_file_size', len( ncmat ) - 1 )
    build.fetch_plugins( [ p ], tmp_path, None, None, tmp_path / 'f' )
    assert 'too large' in p.problem

def test_needs_first( build ):
    def entry( *needs ):
        return { 'depends_on_plugins' : list( needs ) }
    plugins = [ build.Plugin( 'A', entry( 'C' ) ),
                build.Plugin( 'B', entry() ),
                build.Plugin( 'C', entry( 'B', 'Unknown' ) ),
                build.Plugin( 'D', entry( 'E' ) ),
                build.Plugin( 'E', entry( 'D' ) ) ]
    order = [ p.name for p in build.needs_first( plugins ) ]
    # (also with needs in a circle, each plugin once)
    assert order == [ 'B', 'C', 'A', 'E', 'D' ]

# Tests with Emscripten are skipped where it is not activated.
needs_emcc = pytest.mark.skipif( not shutil.which('emcc'),
                                 reason = 'emcc not found' )

_em = '#include <emscripten.h>\n'
_clean_code = 'int g( int x ) { static int a[50000]; return a[x]++; }'

@needs_emcc
@pytest.mark.parametrize( 'code, found', [
    ( _clean_code, None ),
    ( 'extern "C" int em_js_like( int x ) { return x; }', None ),
    ( _em + 'EM_JS( void, never_called, (), { alert(1); } );',
      '__em_js__never_called' ),
    ( _em + 'int g( int x ) { return EM_ASM_INT( { return $0; }, x ); }',
      'em_asm' ),
    ( _em + 'EM_JS_DEPS( some, "$ccall" );', '__em_lib_deps_some' ),
    # (without the macros)
    ( '__attribute__((used)) char x[] asm("__em_js__f") = "()<::>{}";',
      '__em_js__f' ),
    ( '__attribute__((used,section("em_js"))) char x[] = "()<::>{}";',
      'em_js' ),
    ( '__attribute__((used)) char x[] asm("__start_em_asm") = "alert(1)";',
      '__start_em_asm' ) ] )
def test_js_in_object( build, tmp_path, code, found ):
    write( tmp_path / 'a.cc', code )
    subprocess.run( [ 'em++', '-c', 'a.cc' ], cwd = tmp_path, check = True )
    res = build.js_in_object( tmp_path / 'a.o' )
    assert ( res is None ) if found is None else res in ( found, 'em_js',
                                                          'em_lib_deps' )

@needs_emcc
def test_comparable_js( build, tmp_path ):
    def js( *codes ):
        # (linked like the module, see CMakeLists.txt)
        srcs = []
        for i, code in enumerate( codes ):
            srcs.append( f'{i}.cc' )
            write( tmp_path / srcs[-1], code )
        subprocess.run( [ 'em++', '-O3', '-fwasm-exceptions', '-sMODULARIZE',
                          '-sEXPORT_ES6', '-sALLOW_MEMORY_GROWTH',
                          '-sEXPORTED_FUNCTIONS=_malloc,_free,_f',
                          '-sEXPORTED_RUNTIME_METHODS=UTF8ToString,HEAPF64',
                          *srcs, '-o', 'm.mjs' ], cwd = tmp_path, check = True )
        return build.comparable_js( ( tmp_path / 'm.mjs' ).read_text() )
    main = ( '#include <cstdio>\nint g( int );\n'
             'extern "C" int f() { return std::puts("a") + g(1); }' )
    base = js( main, 'int g( int x ) { return x; }' )
    assert js( _clean_code, main ) == base
    # (code put after the body of a function which is never called)
    assert js( main, _em + _clean_code
               + 'EM_JS( void, h, (), { } alert(1); { } );' ) != base
    assert js( main, _em + 'int g( int ) {'
               ' emscripten_run_script( "alert(1)" ); return 1; }' ) != base

def test_why_failed( build ):
    crash = '\nRuntimeError: unreachable\n    at x\n\nNode.js v24.1.0\n'
    why = 'checkplugins: A test function of plugin X crashed: unreachable'
    assert build.why_failed( 1, crash + why ) == why.split( ': ', 1 )[1]
    assert build.why_failed( 1, why + crash ) == why.split( ': ', 1 )[1]
    assert build.why_failed( -6, 'x\nFATAL ERROR: Out of memory\n y\n' ) == (
        'FATAL ERROR: Out of memory' )
    assert build.why_failed( -11, '' ) == 'it was stopped by signal 11'
    assert build.why_failed( 1, crash ) == 'it ended with exit code 1'

@pytest.mark.skipif( not shutil.which('node'), reason = 'node not found' )
def test_crash_in_checkplugins( build, tmp_path ):
    write( tmp_path / 'ncrystal.mjs', 'export default () => {'
           ' throw new WebAssembly.RuntimeError("unreachable\\nhere"); };' )
    for option in ( '--test', _start ):
        assert build.starts( tmp_path, [ build.Plugin( 'X', {} ) ], option
                            ) == 'Starting the module crashed: unreachable here'

def test_semgrep( build, tmp_path ):
    if not build.shutil.which('semgrep'):
        pytest.skip('semgrep not found')
    found = []
    for name, code in (
            ( 'Clean', 'int f() { return asmfoo(1) + mysystem(2); }' ),
            ( 'Js', 'EM_JS(void, f, (), { alert(1); });' ),
            ( 'Asm', 'void f() { asm volatile ("nop"); }' ),
            ( 'Hidden', 'void f() { __asm__("nop"); }' ) ):
        p = build.Plugin( name, { 'github_repo_key': 'someone/x' } )
        p.dir, p.code = tmp_path / 'src' / name, True
        write( p.dir / 'src' / 'NCThing.cc', code )
        found.append( p )
    # (ignore files and comments of the plugin do not count)
    for name in ( '.semgrepignore', '.gitignore' ):
        write( tmp_path / 'src' / 'Hidden' / name, '*\n' )
    # All files count, as the compiler can include any:
    asm = 'void f() { asm("nop"); } // nosemgrep'
    others = ( '.hidden.hh', '.dir/a.hh', 'README', 'a.txt', 'a.gif',
               'tests/a.min.js', '.semgrepignore', 'latin1.hh' )
    for i, name in enumerate( others ):
        p = build.Plugin( f'Other{i}', { 'github_repo_key': 'someone/x' } )
        p.dir, p.code = tmp_path / 'src' / p.name, True
        write( p.dir / name, 'GIF89a\n' + asm )
        if name == 'latin1.hh':
            ( p.dir / name ).write_bytes( b'// \xe9\n' + asm.encode() )
        found.append( p )
    p = build.Plugin( 'CMake', { 'github_repo_key': 'someone/x' } )
    p.dir, p.code = tmp_path / 'src' / 'CMake', True
    write( p.dir / 'CMakeLists.txt', 'FetchContent_Declare( x )' )
    found.append( p )
    build.check_with_semgrep( found, tmp_path / 'work' )
    assert [ p.problem for p in found ] == [
        None, 'Embeds or runs JavaScript (src/NCThing.cc line 1)',
        'Has inline assembly (src/NCThing.cc line 1)',
        'Has inline assembly (src/NCThing.cc line 1)',
        *( f'Has inline assembly ({name} line 2)' for name in others ),
        'Downloads in its CMake files (CMakeLists.txt line 1)' ]

def test_strict_entries( build ):
    p = build.Plugin( 'X', { 'github_repo_key': 'someone/x',
                             'spdx_license': 'Apache 2.0' } )
    assert 'SPDX' in p.problem
    p = build.Plugin( 'X', { 'github_repo_key': 'someone/x',
                             'gitref': 'v1.0', 'spdx_license': 'Apache-2.0' } )
    assert ( p.problem, p.gitref, p.spdx ) == ( None, 'v1.0', 'Apache-2.0' )

def test_forbidden_call( build ):
    files = 'Reads or writes files directly, not through NCrystal'
    for sym, what in (
            ( 'fopen', files ),
            ( 'std::__2::basic_filebuf<char, std::__2::char_traits<char>>'
              '::open(char const*, unsigned int)', files ),
            ( 'vtable for std::__2::basic_ifstream<char, '
              'std::__2::char_traits<char>>', files ),
            ( 'std::__2::__fs::filesystem::__status(std::__2::__fs::'
              'filesystem::path const&, std::__2::error_code*)', files ),
            ( 'system', 'Runs other programs' ),
            ( 'dlopen', 'Loads libraries at run time' ),
            ( 'syscall', 'Makes system calls directly' ),
            ( 'strlen', None ), ( 'systemd', None ),
            ( 'NCrystal::Foo::open(char const*)', None ),
            ( 'std::__2::basic_stringbuf<char>::str() const', None ) ):
        assert build.forbidden_call( sym ) == what, sym
