#!/usr/bin/env python3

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

"""Builds the WebAssembly module of the website (NCrystal plus ncweb.c).

Needs git, cmake and an activated Emscripten SDK (emcmake in PATH). The
NCrystal sources are those given in ncrystal.toml, unless overridden on the
command line, with the patches in patches/ applied. The module is written to
web/src/engine/generated/.
"""

import argparse
import json
import pathlib
import shutil
import subprocess
import tomllib

wasmdir = pathlib.Path(__file__).resolve().parent
reporoot = wasmdir.parent

def run( *cmd, cwd = None ):
    print( '==>', ' '.join( str(e) for e in cmd ), flush = True )
    subprocess.run( [ str(e) for e in cmd ], cwd = cwd, check = True )

def capture( *cmd, cwd = None ):
    return subprocess.run( [ str(e) for e in cmd ], cwd = cwd, check = True,
                           capture_output = True, text = True ).stdout.strip()

def parse_args():
    cfg = tomllib.loads( wasmdir.joinpath('ncrystal.toml').read_text() )
    p = argparse.ArgumentParser( description = __doc__.split('\n\n')[0] )
    p.add_argument( '--repo', default = cfg['repo'],
                    help = 'NCrystal git repository (default: %(default)s)' )
    p.add_argument( '--ref', default = cfg['ref'],
                    help = 'Branch, tag or full commit ID in that repository'
                    ' (default: %(default)s)' )
    p.add_argument( '--src', type = pathlib.Path,
                    help = 'Use this local NCrystal source directory instead'
                    ' of fetching from a repository (it must already have'
                    ' the patches applied, and is not modified)' )
    p.add_argument( '--builddir', type = pathlib.Path,
                    default = reporoot / 'build' / 'wasm',
                    help = 'Directory for temporary files' )
    p.add_argument( '--jobs', '-j', type = int, default = 0,
                    help = 'Number of parallel build jobs (default: all)' )
    args = p.parse_args()
    args.emscripten = cfg['emscripten']
    return args

def check_emscripten( expected ):
    if not shutil.which('emcmake'):
        raise SystemExit( 'ERROR: emcmake not found. Install and activate the'
                          f' Emscripten SDK (version {expected}) first.' )
    found = capture( 'emcc', '-dumpversion' )
    if found != expected:
        print( f'WARNING: Using Emscripten {found} rather than the version'
               f' in ncrystal.toml ({expected}).' )
    return found

def fetch_ncrystal( repo, ref, target ):
    # Shallow fetch which works for branches, tags and commit IDs alike.
    if target.exists():
        shutil.rmtree( target )
    target.mkdir( parents = True )
    run( 'git', 'init', '-q', cwd = target )
    run( 'git', 'fetch', '-q', '--depth', '1', repo, ref, cwd = target )
    run( 'git', 'checkout', '-q', 'FETCH_HEAD', cwd = target )

def find_patches():
    return sorted( wasmdir.joinpath('patches').glob('*.patch') )

def apply_patches( src ):
    for patch in find_patches():
        run( 'git', 'apply', patch, cwd = src )

def check_patches_applied( src ):
    # A patch is applied if it can be taken out again.
    for patch in find_patches():
        cmd = [ 'git', 'apply', '--reverse', '--check', str(patch) ]
        res = subprocess.run( cmd, cwd = src, capture_output = True,
                              check = False )
        if res.returncode:
            raise SystemExit( f'ERROR: The sources in {src} do not include'
                              f' {patch.name}. If it is not part of NCrystal'
                              ' there yet, it can be added by running in'
                              f' that directory: git apply {patch}' )

def cmake_build( srcdir, blddir, jobs, *cfgargs, install = False ):
    run( 'emcmake', 'cmake', '-S', srcdir, '-B', blddir,
         '-DCMAKE_BUILD_TYPE=Release', *cfgargs )
    run( 'cmake', '--build', blddir, '--parallel',
         *( [ jobs ] if jobs else [] ) )
    if install:
        run( 'cmake', '--install', blddir )

def main():
    args = parse_args()
    emversion = check_emscripten( args.emscripten )
    bld = args.builddir.resolve()
    if args.src:
        src, repo, ref = args.src.resolve(), None, None
        check_patches_applied( src )
    else:
        src, repo, ref = bld / 'ncrystal_src', args.repo, args.ref
        fetch_ncrystal( repo, ref, src )
    commit = None
    if src.joinpath('.git').exists():
        commit = capture( 'git', 'rev-parse', 'HEAD', cwd = src )
    if not args.src:
        apply_patches( src )

    prefix = bld / 'ncrystal_install'
    for d in ( prefix, bld / 'ncrystal_bld', bld / 'ncweb_bld' ):
        if d.exists():
            shutil.rmtree( d )
    cmake_build( src / 'ncrystal_core', bld / 'ncrystal_bld', args.jobs,
                 f'-DCMAKE_INSTALL_PREFIX={prefix}',
                 '-DBUILD_SHARED_LIBS=OFF',
                 '-DNCRYSTAL_ENABLE_DATA=EMBED',
                 '-DCMAKE_C_FLAGS=-fwasm-exceptions',
                 '-DCMAKE_CXX_FLAGS=-fwasm-exceptions',
                 install = True )
    cmake_build( wasmdir, bld / 'ncweb_bld', args.jobs,
                 f'-DNCrystal_DIR={prefix}/lib/cmake/NCrystal' )

    outdir = reporoot / 'web' / 'src' / 'engine' / 'generated'
    outdir.mkdir( parents = True, exist_ok = True )
    for fn in ( 'ncrystal.mjs', 'ncrystal.wasm' ):
        shutil.copy( bld / 'ncweb_bld' / fn, outdir / fn )
    version = src.joinpath('VERSION').read_text().strip()
    info = { 'version' : version, 'repo' : repo, 'ref' : ref,
             'commit' : commit, 'emscripten' : emversion,
             'patches' : [ p.name for p in find_patches() ] }
    outdir.joinpath('buildinfo.json').write_text( json.dumps(info, indent=2)
                                                  + '\n' )
    print( f'Wrote NCrystal {version} WebAssembly module to {outdir}' )

if __name__ == '__main__':
    main()
