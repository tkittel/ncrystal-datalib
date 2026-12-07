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

Needs git, cmake, PyYAML and an activated Emscripten SDK (emcmake in PATH).
The NCrystal sources are those given in ncrystal.toml, unless overridden on
the command line, with the patches in patches/ applied. The module is written
to web/src/engine/generated/.

The plugins in the plugin database of NCrystal (devel/plugin_database.yml in
its sources) are fetched as well. Their code is compiled into the module, and
their data files are written to web/public/plugins/. A plugin which can not
be fetched or built is left out, and the reason is noted in buildinfo.json.
"""

import argparse
import json
import pathlib
import re
import shutil
import subprocess
import time
import tomllib

import yaml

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
    p.add_argument( '--quick', action = 'store_true',
                    help = 'Use the NCrystal library built by an earlier run'
                    ' if there is one (for work on ncweb.c or on plugins)' )
    p.add_argument( '--no-plugins', action = 'store_true',
                    help = 'Leave out all plugins' )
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

def cmake_configure( srcdir, blddir, *cfgargs ):
    run( 'emcmake', 'cmake', '-S', srcdir, '-B', blddir,
         '-DCMAKE_BUILD_TYPE=Release', *cfgargs )

def cmake_build( blddir, jobs, target = None ):
    run( 'cmake', '--build', blddir, '--parallel',
         *( [ jobs ] if jobs else [] ),
         *( [ '--target', target ] if target else [] ) )

def builds( blddir, jobs, target = None ):
    # Whether the target can be built (errors are printed, but do not stop).
    try:
        cmake_build( blddir, jobs, target )
    except subprocess.CalledProcessError:
        return False
    return True

class Plugin:
    """A plugin in the plugin database of NCrystal."""

    def __init__( self, name, entry ):
        self.name = name
        # (paragraphs are separated by empty lines)
        pars = re.split( r'\n\s*\n', entry.get('description','').strip() )
        self.description = '\n\n'.join( ' '.join(p.split()) for p in pars )
        self.repo = 'https://github.com/' + entry['github_repo_key']
        self.subdir = entry.get('repo_subdir') or None
        self.commit = None
        # Directory with its sources, once fetched:
        self.dir = None
        # Whether it has code (otherwise only data files):
        self.code = False
        # Its data files:
        self.files = []
        # Whether its licence is among the files of the website:
        self.licence = False
        # Why it is left out, if it is:
        self.problem = None

    def info( self ):
        ok = not self.problem
        return { 'name' : self.name, 'description' : self.description,
                 'repo' : self.repo, 'subdir' : self.subdir,
                 'commit' : self.commit, 'code' : ok and self.code,
                 'files' : [ file_info(f) for f in self.files ] if ok else [],
                 'licence' : ok and self.licence,
                 'problem' : self.problem }

def file_info( path ):
    # The comments at the top of an NCMAT file tell what it is.
    comments = []
    if path.suffix == '.ncmat':
        with path.open( encoding = 'utf8', errors = 'replace' ) as fh:
            next( fh, None )
            for line in fh:
                if not line.startswith('#'):
                    break
                comments.append( line[1:].rstrip() )
    return { 'name' : path.name, 'size' : path.stat().st_size,
             'comments' : comments }

def read_plugin_database( src ):
    text = src.joinpath('devel','plugin_database.yml').read_text()
    return [ Plugin(k,v) for k,v in yaml.safe_load(text).items() ]

def fetch_repo( repo, target, attempts = 3 ):
    # The latest state of the default branch (without history).
    for attempt in range( attempts ):
        if target.exists():
            shutil.rmtree( target )
        target.mkdir( parents = True )
        try:
            run( 'git', 'init', '-q', cwd = target )
            run( 'git', 'fetch', '-q', '--depth', '1', repo, 'HEAD',
                 cwd = target )
            run( 'git', 'checkout', '-q', 'FETCH_HEAD', cwd = target )
            return True
        except subprocess.CalledProcessError:
            if attempt + 1 < attempts:
                time.sleep( 5 * ( attempt + 1 ) )
    return False

def fetch_plugins( plugins, ncrystal_src, ncrystal_repo, ncrystal_commit,
                   target ):
    fetched = {}
    for p in plugins:
        if p.repo.endswith('/mctools/ncrystal'):
            # The examples in NCrystal itself: use the sources at hand.
            # (the commit is only told if it is known which repository
            # it is in)
            root = ncrystal_src
            p.commit = ncrystal_commit if ncrystal_repo else None
            p.repo = ncrystal_repo or p.repo
        else:
            if p.repo not in fetched:
                d = target / p.repo.split('/',3)[3].replace('/','_')
                fetched[p.repo] = d if fetch_repo( p.repo, d ) else None
            root = fetched[p.repo]
            if not root:
                p.problem = 'Its sources could not be fetched'
                continue
            p.commit = capture( 'git', 'rev-parse', 'HEAD', cwd = root )
        p.dir = root / p.subdir if p.subdir else root
        inspect_plugin( p )

def inspect_plugin( p ):
    # Plugins are laid out like the examples in the NCrystal repository:
    # either with code (examples/plugin) or with data files only
    # (examples/plugin_dataonly).
    namefile = p.dir / 'ncplugin_name.txt'
    datadir = p.dir / 'src' / f'ncrystal_plugin_{p.name}' / 'data'
    if namefile.is_file():
        if namefile.read_text().split() != [ p.name ]:
            p.problem = 'Its name differs from that in the plugin database'
            return
        p.code = True
        pattern = 'data/*.ncmat'
        cmakefile = p.dir / 'CMakeLists.txt'
        if cmakefile.is_file():
            m = re.search( r'set\(\s*ncplugin_data_file_pattern\s+"([^"]*)"',
                           cmakefile.read_text() )
            pattern = m.group(1) if m else pattern
        found = p.dir.glob( pattern ) if pattern else []
    elif datadir.is_dir():
        found = datadir.iterdir()
    else:
        p.problem = 'The layout of its sources is not recognised'
        return
    p.files = sorted( f for f in found if f.is_file()
                      and re.fullmatch( r'[A-Za-z0-9][A-Za-z0-9_.+-]*', f.name )
                      and f.suffix != '.py' )

def build_module( plugins, bld, jobs, prefix ):
    # Builds the module with the code of as many plugins as possible.
    blddir = bld / 'ncweb_bld'
    candidates = [ p for p in plugins if p.code and not p.problem ]
    def configure( linked ):
        cmake_configure( wasmdir, blddir,
                         f'-DNCrystal_DIR={prefix}/lib/cmake/NCrystal',
                         '-DNCWEB_PLUGINS=' + ';'.join( f'{p.name}={p.dir}'
                                                        for p in candidates ),
                         '-DNCWEB_PLUGINS_LINKED=' + ';'.join( p.name for p
                                                               in linked ) )
    configure( [] )
    good = []
    for p in candidates:
        if builds( blddir, jobs, f'ncwebplugin_{p.name}' ):
            good.append( p )
        else:
            p.problem = 'Its code could not be compiled for the web'
    configure( good )
    if builds( blddir, jobs ):
        return
    # Something does not link. Add the plugins one at a time, to find those
    # which can not be linked with the rest:
    linked = []
    for p in good:
        configure( [ *linked, p ] )
        if builds( blddir, jobs ):
            linked.append( p )
        else:
            p.problem = 'Its code could not be linked for the web'
    configure( linked )
    cmake_build( blddir, jobs )

def write_plugin_data( plugins, outdir ):
    # Data files are fetched by the website one at a time, when needed. The
    # licence of each plugin goes with them, as the website passes on its
    # code and data.
    if outdir.exists():
        shutil.rmtree( outdir )
    for p in plugins:
        if p.problem:
            continue
        d = outdir / p.name
        d.mkdir( parents = True )
        for f in p.files:
            shutil.copy( f, d / f.name )
        licence = p.dir / 'LICENSE'
        if licence.is_file():
            shutil.copy( licence, d / 'LICENSE' )
            p.licence = True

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
    quick = args.quick and prefix.joinpath('lib','cmake','NCrystal').is_dir()
    for d in ( bld / 'ncweb_bld',
               *( [] if quick else [ prefix, bld / 'ncrystal_bld' ] ) ):
        if d.exists():
            shutil.rmtree( d )
    if not quick:
        cmake_configure( src / 'ncrystal_core', bld / 'ncrystal_bld',
                         f'-DCMAKE_INSTALL_PREFIX={prefix}',
                         '-DBUILD_SHARED_LIBS=OFF',
                         '-DNCRYSTAL_ENABLE_DATA=EMBED',
                         '-DCMAKE_C_FLAGS=-fwasm-exceptions',
                         '-DCMAKE_CXX_FLAGS=-fwasm-exceptions' )
        cmake_build( bld / 'ncrystal_bld', args.jobs )
        run( 'cmake', '--install', bld / 'ncrystal_bld' )

    plugins = [] if args.no_plugins else read_plugin_database( src )
    fetch_plugins( plugins, src, repo, commit, bld / 'plugins_src' )
    build_module( plugins, bld, args.jobs, prefix )
    write_plugin_data( plugins, reporoot / 'web' / 'public' / 'plugins' )

    outdir = reporoot / 'web' / 'src' / 'engine' / 'generated'
    outdir.mkdir( parents = True, exist_ok = True )
    for fn in ( 'ncrystal.mjs', 'ncrystal.wasm' ):
        shutil.copy( bld / 'ncweb_bld' / fn, outdir / fn )
    version = src.joinpath('VERSION').read_text().strip()
    info = { 'version' : version, 'repo' : repo, 'ref' : ref,
             'commit' : commit, 'emscripten' : emversion,
             'patches' : [ p.name for p in find_patches() ],
             'plugins' : [ p.info() for p in plugins ] }
    outdir.joinpath('buildinfo.json').write_text( json.dumps(info, indent=2)
                                                  + '\n' )
    for p in plugins:
        print( f'Plugin {p.name}:', p.problem or
               ( 'code and ' if p.code else '' )
               + f'{len(p.files)} data files' )
    print( f'Wrote NCrystal {version} WebAssembly module to {outdir}' )

if __name__ == '__main__':
    main()
