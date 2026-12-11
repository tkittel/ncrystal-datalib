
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

"""Tests of how wasm/build.py reads plugins (the building itself is tested by
the tests of the website, which use the module)."""

import importlib.util
import pathlib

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
    for name in ( 'NoRepo', 'BadRepo', 'Outside', 'JustText' ):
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

def test_largest_working( build ):
    # All if they work together, else those which work when added in turn:
    tried = []
    def works( names ):
        tried.append( list(names) )
        return 'b' not in names and not { 'c', 'd' } <= set( names )
    assert build.largest_working( [ 'a', 'c' ], works ) == [ 'a', 'c' ]
    assert tried == [ [ 'a', 'c' ] ]
    assert build.largest_working( list('abcde'), works ) == list('ace')
    assert build.largest_working( [], works ) == []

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
        if '--components' in cmd:
            raise build.subprocess.TimeoutExpired( cmd, timeout )
        return build.subprocess.CompletedProcess(
            cmd, 1 if '--test' in cmd else 0,
            stderr = 'Something.\ncheckplugins: A test failed: why\n' )
    monkeypatch.setenv( 'EMSDK_NODE', 'node' )
    monkeypatch.setattr( build.subprocess, 'run', fakerun )
    assert build.starts( tmp_path, [ p ] ) is None
    assert build.starts( tmp_path, [ p ], 'test' ) == 'A test failed: why'
    assert build.starts( tmp_path, [ p ], 'components',
                         timeout = 30 ) == 'it takes over 30 s'
    assert cmds[0][-1] == 'WithCode'
    assert cmds[1][-2:] == [ '--test', 'WithCode' ]
    assert cmds[2][-2:] == [ '--components', 'WithCode' ]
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

def test_imports_from_js( build, tmp_path ):
    # (a module with a type section, then an import section of 2 entries)
    f = tmp_path / 'm.wasm'
    f.write_bytes( b'\0asm\1\0\0\0' + bytes( [ 1, 4, 1, 0x60, 0, 0 ] )
                   + bytes( [ 2, 1, 2 ] ) )
    assert build.imports_from_js( f ) == 2
    f.write_bytes( b'\0asm\1\0\0\0' )
    assert build.imports_from_js( f ) == 0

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
    # (a .semgrepignore of the plugin does not count)
    write( tmp_path / 'src' / 'Hidden' / '.semgrepignore', '*\n' )
    build.check_with_semgrep( found, tmp_path / 'work' )
    assert [ p.problem for p in found ] == [
        None, 'Embeds or runs JavaScript (src/NCThing.cc line 1)',
        'Has inline assembly (src/NCThing.cc line 1)',
        'Has inline assembly (src/NCThing.cc line 1)' ]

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
