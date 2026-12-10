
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

"""Checks of the files of the repository, after those of ncdevtool in the
NCrystal repository: licence banners, text format and size, work-in-progress
markers, parsing of JSON and TOML files, and the linters ruff and biome."""

import shutil
import subprocess
import sys
import tomllib

from .errors import DataError
from .jsonfmt import strict_loads
from .paths import reporoot

# The licence banner of NCrystal, with "//" comments:
banner = """\
////////////////////////////////////////////////////////////////////////////////
//                                                                            //
//  This file is part of NCrystal (see https://mctools.github.io/ncrystal/)   //
//                                                                            //
//  Copyright 2015-2026 NCrystal developers                                   //
//                                                                            //
//  Licensed under the Apache License, Version 2.0 (the "License");           //
//  you may not use this file except in compliance with the License.          //
//  You may obtain a copy of the License at                                   //
//                                                                            //
//      http://www.apache.org/licenses/LICENSE-2.0                            //
//                                                                            //
//  Unless required by applicable law or agreed to in writing, software       //
//  distributed under the License is distributed on an "AS IS" BASIS,         //
//  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.  //
//  See the License for the specific language governing permissions and       //
//  limitations under the License.                                            //
//                                                                            //
////////////////////////////////////////////////////////////////////////////////
"""

def _restyled( first, last, fill ):
    # The banner with other comment markers: frame lines filled with fill,
    # other lines between first and last.
    out = []
    for line in banner.splitlines():
        if set( line ) == { '/' }:
            out.append( first + fill * ( len(line) - 2 * len(first) ) + last )
        else:
            out.append( first + line[2:-2] + last )
    return '\n'.join( out ) + '\n'

banner_hash = _restyled( '##', '##', '#' )
banner_c = _restyled( '/*', '*/', '*' )

# Banners which may start files, by file extension (files without one are
# only checked if they are Python scripts):
_python = '#!/usr/bin/env python'
_banners = {
    '.py': [ banner_hash, _python + '3\n\n' + banner_hash ],
    '': [ _python + '3\n\n' + banner_hash ],
    '.txt': [ banner_hash ], '.cmake': [ banner_hash ],
    '.ts': [ banner ], '.tsx': [ banner ], '.mts': [ banner ],
    '.js': [ banner ], '.jsx': [ banner ], '.mjs': [ banner ],
    '.cjs': [ banner ], '.cc': [ banner ], '.hh': [ banner ],
    '.c': [ banner_c ], '.h': [ banner_c ], '.css': [ banner_c ],
    '.html': [ '<!doctype html>\n<!--\n' + banner ],
}

# Files which are not text:
_binary = { '.ico', '.png', '.jpg', '.gif', '.webp', '.woff', '.woff2' }

# Largest size of a file (kB), and larger ones allowed by a deliberate choice:
max_size_kb = 100
max_size_kb_of = {
    '3rdparty/exfor/13761010.json': 220,
    '3rdparty/exfor/14141002.json': 160,
    '3rdparty/exfor/23605002.json': 280,
    '3rdparty/exfor/23605003.json': 280,
    '3rdparty/exfor/32927002.json': 180,
}

# The work-in-progress marker, and files where it is expected:
_marker = 'fix' + 'me'
_marker_allowed = { '.github/workflows/' + _marker + '.yml': 1 }

def files():
    """Relative paths of the files of the repository (also those not yet
    committed, but not those ignored by git)."""
    out = subprocess.run( [ 'git', 'ls-files', '--cached', '--others',
                            '--exclude-standard' ], cwd = reporoot,
                          capture_output = True, text = True, check = True )
    return sorted( f for f in out.stdout.splitlines()
                   if ( reporoot / f ).is_file() )

def _texts():
    for f in files():
        path = reporoot / f
        if path.suffix not in _binary:
            yield f, path.read_bytes()

def banner_problem( relpath, text ):
    """What is wrong with the licence banner of a file, if anything."""
    path = reporoot / relpath
    if path.suffix == '.txt' and path.name != 'CMakeLists.txt':
        return None
    allowed = _banners.get( path.suffix )
    if allowed is None or ( path.suffix == ''
                            and not text.startswith( _python ) ):
        return None
    # (an empty line before it is fine, as in NCrystal)
    if any( text.removeprefix( '\n' ).startswith( b ) for b in allowed ):
        return None
    return 'no licence banner, or one which differs from that of NCrystal'

def text_problem( relpath, text ):
    """What is wrong with the format of a text file, if anything."""
    if not text:
        return None
    lines = text.split( '\n' )
    if not text.endswith( '\n' ):
        return 'no newline at the end'
    if '\r' in text:
        return 'carriage returns (Windows line endings)'
    if any( '\t' in line for line in lines ):
        return 'tabs'
    # (in a patch, empty lines of context are a single space)
    if ( not relpath.endswith( '.patch' )
         and any( line.endswith( ' ' ) for line in lines ) ):
        return 'spaces at the end of a line'
    if text.endswith( '\n\n\n' ):
        return 'more than one empty line at the end'
    return None

def _check_licence():
    problems = []
    for f, data in _texts():
        p = banner_problem( f, data.decode( 'utf-8', 'replace' ) )
        if p:
            problems.append( f'{f}: {p}' )
    return problems

def _check_misc():
    problems = []
    all_files = files()
    for f, limit in max_size_kb_of.items():
        if f not in all_files:
            problems.append( f'{f}: in max_size_kb_of, but not a file' )
        if limit <= max_size_kb:
            problems.append( f'{f}: limit in max_size_kb_of is not above'
                             f' the default ({max_size_kb} kB)' )
    for f in all_files:
        size_kb = ( reporoot / f ).stat().st_size / 1024
        if size_kb > max_size_kb_of.get( f, max_size_kb ):
            problems.append( f'{f}: too large ({size_kb:.0f} kB)' )
    for f, data in _texts():
        try:
            text = data.decode( 'utf-8' )
        except UnicodeDecodeError:
            problems.append( f'{f}: not UTF-8' )
            continue
        p = text_problem( f, text )
        if p:
            problems.append( f'{f}: {p}' )
    return problems

def _check_marker():
    problems = []
    for f, data in _texts():
        n = data.decode( 'utf-8', 'replace' ).lower().count( _marker )
        if n > _marker_allowed.get( f, 0 ):
            problems.append( f'{f}: {n} "{_marker}" marker(s)' )
    return problems

def _check_parse():
    problems = []
    for f, data in _texts():
        try:
            if f.endswith( '.json' ):
                strict_loads( data )
            elif f.endswith( '.toml' ):
                tomllib.loads( data.decode( 'utf-8' ) )
        except ( ValueError, tomllib.TOMLDecodeError ) as e:
            problems.append( f'{f}: {e}' )
    return problems

def _run( name, cmd, cwd ):
    rv = subprocess.run( cmd, cwd = cwd, check = False )
    return [] if rv.returncode == 0 else [ f'{name} found problems (above)' ]

def _check_ruff():
    ruff = shutil.which( 'ruff' )
    cmd = [ ruff ] if ruff else [ sys.executable, '-m', 'ruff' ]
    if not ruff and subprocess.run( [ *cmd, '--version' ], check = False,
                                    capture_output = True ).returncode:
        raise DataError( 'ruff is not installed' )
    return _run( 'ruff', [ *cmd, 'check', '--quiet' ], reporoot )

def _check_biome():
    biome = reporoot / 'web' / 'node_modules' / '.bin' / 'biome'
    if not biome.exists():
        raise DataError( 'biome is not installed (run "npm ci" in web/)' )
    return _run( 'biome', [ str( biome ), 'check' ], reporoot / 'web' )

# The checks, by name, each giving a list of problems:
checks = {
    'licence': _check_licence,
    'misc': _check_misc,
    _marker: _check_marker,
    'parse': _check_parse,
    'ruff': _check_ruff,
    'biome': _check_biome,
}
