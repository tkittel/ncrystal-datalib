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

"""Builds the WebAssembly module of the website (NCrystal and its plugins).

Needs git, cmake, PyYAML and an activated Emscripten SDK (emcmake in PATH).
The NCrystal sources are those given in ncrystal.toml, unless overridden on
the command line, with the patches in patches/ applied. The module is written
to web/src/engine/generated/.

The plugins in the plugin database of NCrystal (devel/plugin_database.yml in
its sources) are fetched as well. Their code is compiled into the module, and
their data files are written to web/public/plugins/. A plugin which can not
be fetched or built is left out, and the reason is noted in buildinfo.json.

With --strict, the build fails if any plugin is left out, with one line for
each, and plugins are checked more closely (for the plugin database of
NCrystal, see docs/design.md).

With --only, the module has only the data files of the standard data library
named, and no plugins, and the website built from it (npm run build) has only
the validation plots of those: a small build for previews of proposed data
files (with --src, from NCrystal sources which have them). Its zip file is
opened with "ncdevtool previewsitezip" of NCrystal (or another local web
server, see the README.txt written to web/public/). With --old,
the validation plots also show the curves of the previous versions of those
files which are in the directory given (not embedded in the module).
"""

import argparse
import concurrent.futures
import hashlib
import json
import math
import os
import pathlib
import re
import shutil
import signal
import subprocess
import tempfile
import time
import tomllib

import yaml

wasmdir = pathlib.Path(__file__).resolve().parent
reporoot = wasmdir.parent

def run( *cmd, cwd = None, timeout = None ):
    cmd = [ str(e) for e in cmd ]
    print( '==>', ' '.join( cmd ), flush = True )
    if timeout is None:
        subprocess.run( cmd, cwd = cwd, check = True )
        return
    # (in a process group, so that what it started is stopped with it)
    with subprocess.Popen( cmd, cwd = cwd, start_new_session = True ) as p:
        try:
            code = p.wait( timeout )
        except BaseException:
            os.killpg( p.pid, signal.SIGKILL )
            raise
    if code:
        raise subprocess.CalledProcessError( code, cmd )

def warn( msg ):
    # (shown with the run on GitHub, where the output is rarely read)
    print( f'WARNING: {msg}', flush = True )
    if os.environ.get('GITHUB_ACTIONS'):
        print( f'::warning::{msg}', flush = True )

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
                    help = 'Use the NCrystal library built by an earlier'
                    ' run from the same sources (for work on'
                    ' ncweb_plugins.cc or on plugins)' )
    p.add_argument( '--no-plugins', action = 'store_true',
                    help = 'Leave out all plugins' )
    p.add_argument( '--example-plugins', action = 'store_true',
                    help = 'Only the example plugins in the NCrystal sources'
                    ' (no others are fetched)' )
    p.add_argument( '--only', metavar = 'FILES',
                    help = 'Only these data files of the standard data'
                    ' library, separated by commas, and no plugins' )
    p.add_argument( '--old', type = pathlib.Path, metavar = 'DIR',
                    help = 'With --only: show also the curves of the files'
                    ' of the same names in this directory (previous'
                    ' versions) in the validation plots' )
    p.add_argument( '--strict', action = 'store_true',
                    help = 'Fail if any plugin is left out, and check plugins'
                    ' more closely (needs semgrep)' )
    args = p.parse_args()
    args.emscripten = cfg['emscripten']
    if args.only is not None:
        args.only = sorted( { n.strip().removeprefix('stdlib::')
                              for n in args.only.split(',') if n.strip() } )
        if not args.only:
            p.error( '--only needs at least one file' )
        args.no_plugins = True
    args.old_names = None
    if args.old is not None:
        if args.only is None:
            p.error( '--old needs --only' )
        # (checked before the long build)
        args.old_names = [ n for n in args.only
                           if args.old.joinpath(n).is_file() ]
        if not args.old_names:
            p.error( f'none of the files of --only is in {args.old}' )
    return args

def write_old( names, olddir, outdir ):
    # The previous versions of files in --only, for the curves of the
    # validation plots (the names, or None without --old).
    if outdir.exists():
        shutil.rmtree( outdir )
    if names is None:
        return None
    outdir.mkdir( parents = True )
    for n in names:
        shutil.copy( olddir / n, outdir / n )
    return names

def write_readme( only, outdir ):
    # For opening a build of only some data files, e.g. from a zip file.
    path = outdir / 'README.txt'
    if only is None:
        path.unlink( missing_ok = True )
        return
    outdir.mkdir( parents = True, exist_ok = True )
    path.write_text( 'A build of the NCrystal data library website with only'
                     ' the data files ' + ', '.join( only ) + '. To open its'
                     ' zip file: "ncdevtool previewsitezip <zipfile>" (in'
                     ' the NCrystal sources). Or run "python3 -m http.server"'
                     ' in the unzipped directory and go to'
                     ' http://localhost:8000/ (browsers do not run it from'
                     ' files directly).\n' )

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
    if not fetch_repo( repo, ref, target ):
        raise SystemExit( f'ERROR: NCrystal ({ref} of {repo}) could not be'
                          ' fetched' )

def find_patches():
    return sorted( wasmdir.joinpath('patches').glob('*.patch') )

def apply_patches( src ):
    for patch in find_patches():
        try:
            run( 'git', 'apply', patch, cwd = src )
        except subprocess.CalledProcessError:
            raise SystemExit( f'ERROR: {patch.name} does not apply to the'
                              ' NCrystal sources (if they include it now,'
                              ' remove it from wasm/patches/)' ) from None

def check_patches_applied( src ):
    # A patch is applied if it can be taken out again, after those which come
    # after it. This is tried on a copy of the files which they change.
    patches = find_patches()
    with tempfile.TemporaryDirectory() as tmp:
        for patch in patches:
            for line in capture( 'git', 'apply', '--numstat', '-z',
                                 patch ).split('\0'):
                name = line.split('\t')[-1]
                if name and src.joinpath( name ).is_file():
                    copy = pathlib.Path( tmp, name )
                    copy.parent.mkdir( parents = True, exist_ok = True )
                    shutil.copy( src / name, copy )
        # (git apply ignores files outside of a repository which it is run
        # in, so none above the copy counts)
        env = dict( os.environ,
                    GIT_CEILING_DIRECTORIES = str( pathlib.Path(tmp).parent ) )
        missing = [ p for p in reversed( patches ) if subprocess.run(
            [ 'git', 'apply', '--reverse', str(p) ], cwd = tmp, env = env,
            capture_output = True, check = False ).returncode ][::-1]
    if missing:
        raise SystemExit( f'ERROR: The sources in {src} do not include '
                          + ', '.join( p.name for p in missing )
                          + '. What is not part of NCrystal there yet can be'
                          ' added by running in that directory: git apply '
                          + ' '.join( str(p) for p in missing ) )

def hash_of_sources( src ):
    # Of all that the NCrystal library is built from.
    digest = hashlib.sha256()
    for f in sorted( [ *src.joinpath('ncrystal_core').rglob('*'),
                       *src.joinpath('data').rglob('*'),
                       src / 'ncrystal_python' / 'src' / 'NCrystal'
                       / '_ncmat2cpp_impl.py' ] ):
        if f.is_file():
            data = f.read_bytes()
            digest.update( f'{f.relative_to(src)}\0{len(data)}\0'.encode() )
            digest.update( data )
    return digest.hexdigest()

def cmake_configure( srcdir, blddir, *cfgargs ):
    run( 'emcmake', 'cmake', '-S', srcdir, '-B', blddir,
         '-DCMAKE_BUILD_TYPE=Release', *cfgargs )

def cmake_build( blddir, jobs, *targets, keep_going = False, timeout = None ):
    ninja = blddir.joinpath('build.ninja').exists()
    run( 'cmake', '--build', blddir, '--parallel',
         *( [ jobs ] if jobs else [] ),
         *( [ '--target', *targets ] if targets else [] ),
         *( [ '--', '-k0' if ninja else '-k' ] if keep_going else [] ),
         timeout = timeout )

def builds( blddir, jobs, *targets, keep_going = False, timeout = None ):
    # Whether the targets can be built, in time (errors are printed, but do
    # not stop).
    try:
        cmake_build( blddir, jobs, *targets, keep_going = keep_going,
                     timeout = timeout )
    except ( subprocess.CalledProcessError, subprocess.TimeoutExpired ):
        return False
    return True

class Plugin:
    """A plugin in the plugin database of NCrystal."""

    def __init__( self, name, entry ):
        # Nothing in an entry is relied on: one which can not be made sense
        # of gives a plugin which is left out.
        entry = entry if isinstance( entry, dict ) else {}
        self.name = str( name )
        # (paragraphs are separated by empty lines)
        pars = re.split( r'\n\s*\n', str( entry.get('description') or '' ) )
        self.description = '\n\n'.join( ' '.join(p.split()) for p in pars
                                         if p.strip() )
        key = str( entry.get('github_repo_key') or '' )
        self.repo = 'https://github.com/' + key
        self.subdir = str( entry.get('repo_subdir') or '' ).strip('/') or None
        # (a branch, tag or commit, else the default branch)
        self.gitref = str( entry.get('gitref') or '' ) or None
        # The SPDX id of its licence:
        self.spdx = entry.get('spdx_license')
        # Names of the other plugins it needs (switched on along with it):
        needs = entry.get('depends_on_plugins') or []
        self.needs = ( [ str(n) for n in needs ]
                       if isinstance( needs, list ) else [] )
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
        if not re.fullmatch( r'[A-Za-z][A-Za-z0-9_]*', self.name ):
            # (it becomes part of the names of C functions and of files)
            self.problem = 'Its name can not be used here'
        elif ( not re.fullmatch( r'[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+', key )
               or { '.', '..' } & set( key.split('/') )
               or '..' in ( self.subdir or '' ).split('/') ):
            self.problem = 'The plugin database does not tell where it is'
        elif not isinstance( needs, list ):
            self.problem = ( 'The plugin database does not tell which'
                             ' plugins it needs' )
        elif not re.fullmatch( r'[A-Za-z0-9_./-]*', self.gitref or '' ):
            self.problem = ( 'The plugin database does not tell which'
                             ' version of it to take' )
        elif not ( self.spdx is None or ( isinstance( self.spdx, str ) and
                   re.fullmatch( r'[A-Za-z0-9.+-]+', self.spdx ) ) ):
            self.problem = ( 'The plugin database does not tell the SPDX id'
                             ' of its licence' )

    def info( self ):
        ok = not self.problem
        return { 'name' : self.name, 'description' : self.description,
                 'repo' : self.repo, 'subdir' : self.subdir,
                 'commit' : self.commit, 'code' : ok and self.code,
                 'files' : [ file_info(f) for f in self.files ] if ok else [],
                 'licence' : ok and self.licence,
                 'needs' : self.needs,
                 'problem' : self.problem }

def with_needs( plugin, plugins ):
    # The plugin, and the plugins it needs (also indirectly), as far as
    # they are in the database.
    byname = { p.name : p for p in plugins }
    out = [ plugin ]
    for p in out:
        out += [ byname[n] for n in p.needs
                 if n in byname and byname[n] not in out ]
    return out

def needs_first( plugins ):
    # The plugins in the order of the database, except that each comes after
    # those it needs (the order in which they are switched on).
    byname = { p.name : p for p in plugins }
    out = []
    def add( p, seen ):
        if p in out or p in seen:
            return
        for n in p.needs:
            if n in byname:
                add( byname[n], [ *seen, p ] )
        out.append( p )
    for p in plugins:
        add( p, [] )
    return out

def leave_out_unmet( plugins ):
    # Plugins which need a plugin which is left out (or unknown) are left
    # out as well.
    byname = { p.name : p for p in plugins }
    changed = True
    while changed:
        changed = False
        for p in plugins:
            if p.problem:
                continue
            for n in p.needs:
                if n not in byname or byname[n].problem:
                    p.problem = f'It needs the plugin {n}, which is left out'
                    changed = True
                    break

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
    # Without a database which can be read, there are no plugins.
    path = src.joinpath('devel','plugin_database.yml')
    try:
        db = yaml.safe_load( path.read_text() )
    except ( OSError, yaml.YAMLError ) as e:
        warn( f'No plugins, as their database could not be read: {e}' )
        return []
    if not isinstance( db, dict ):
        warn( 'No plugins, as their database is not as expected' )
        return []
    return [ Plugin(k,v) for k,v in db.items() ]

def is_example( p ):
    # Whether it is an example in the NCrystal sources.
    return p.repo.endswith('/mctools/ncrystal')

def fetch_repo( repo, ref, target, attempts = 3 ):
    # A branch, tag or commit, or the latest state of the default branch
    # (without history).
    for attempt in range( attempts ):
        if target.exists():
            shutil.rmtree( target )
        target.mkdir( parents = True )
        try:
            run( 'git', 'init', '-q', cwd = target )
            # (giving up on a remote which stalls)
            run( 'git', '-c', 'http.lowSpeedLimit=1000',
                 '-c', 'http.lowSpeedTime=60', 'fetch', '-q', '--depth', '1',
                 repo, ref or 'HEAD', cwd = target )
            run( 'git', 'checkout', '-q', 'FETCH_HEAD', cwd = target )
            return True
        except subprocess.CalledProcessError:
            if attempt + 1 < attempts:
                time.sleep( 5 * ( attempt + 1 ) )
    return False

def fetch_plugins( plugins, ncrystal_src, ncrystal_repo, ncrystal_commit,
                   target ):
    # (the examples in NCrystal itself are in the sources at hand)
    own = is_example
    def repodir( repo, ref ):
        # (owner/name, as the names of GitHub accounts have no "/")
        d = target / repo.split('/',3)[3]
        return d.with_name( f'{d.name}@{ref.replace("/","@")}' ) if ref else d
    repos = sorted( { ( p.repo, p.gitref or '' ) for p in plugins
                      if not p.problem and not own( p ) } )
    with concurrent.futures.ThreadPoolExecutor( 8 ) as pool:
        ok = list( pool.map( lambda r: fetch_repo( *r, repodir( *r ) ),
                             repos ) )
    fetched = { r: repodir( *r ) if good else None
                for r, good in zip( repos, ok, strict = True ) }
    for p in plugins:
        if p.problem:
            continue
        if own( p ):
            # (the commit is only told if it is known which repository
            # it is in)
            root = ncrystal_src
            p.commit = ncrystal_commit if ncrystal_repo else None
            p.repo = ncrystal_repo or p.repo
        else:
            root = fetched[ ( p.repo, p.gitref or '' ) ]
            if not root:
                p.problem = 'Its sources could not be fetched'
                continue
            p.commit = capture( 'git', 'rev-parse', 'HEAD', cwd = root )
        p.dir = root / p.subdir if p.subdir else root
        if not p.dir.is_dir():
            p.problem = 'The layout of its sources is not recognised'
        elif not ( licence := licence_of( p.dir / 'LICENSE' ) ):
            p.problem = 'Its licence is not among those accepted here'
        elif p.spdx and p.spdx != licence:
            p.problem = ( f'Its licence is not {p.spdx}, as the plugin'
                          ' database tells' )
        else:
            inspect_plugin( p )
            if not p.problem and any( f.stat().st_size > _max_file_size
                                      for f in p.files ):
                p.problem = 'A data file of it is too large for the website'

# (GitHub Pages takes no file over 100 MB)
_max_file_size = 90e6

# The licences accepted for plugins (see docs/design.md), by SPDX id, as
# SHA-256 sums of their texts without copyright statements and with
# whitespace normalised. Only texts in use are listed.
_licences = {
    'Apache-2.0' : {
        '0649bc87ac07c40d996369e9e058b11734e3eedb25ae8be9e6293f1efb340353',
        # (with a note on top, in mctools/ncrystal-extra)
        'd10f6df371c882e94a5854e1500be397abb4143d09ec6b0bcef8b44693bf4e08',
    },
}

# Lines of copyright statements, which differ between plugins:
_copyright = re.compile( r'^\s*copyright\s*(\(c\)|©|\d|\[)', re.IGNORECASE )

def licence_of( path ):
    # The SPDX id of an accepted licence, else None. The text is compared
    # without copyright statements and whitespace.
    if not path.is_file():
        return None
    lines = [ line for line in path.read_text( errors = 'replace' ).splitlines()
              if not _copyright.match( line ) ]
    text = ' '.join( ' '.join( lines ).split() )
    digest = hashlib.sha256( text.encode() ).hexdigest()
    return next( ( k for k, v in _licences.items() if digest in v ), None )

def inspect_plugin( p ):
    # Plugins are laid out like the examples in the NCrystal repository:
    # either with code (examples/plugin) or with data files only
    # (examples/plugin_dataonly).
    namefile = p.dir / 'ncplugin_name.txt'
    datadir = p.dir / 'src' / f'ncrystal_plugin_{p.name}' / 'data'
    if namefile.is_file():
        if namefile.read_text( errors = 'replace' ).split() != [ p.name ]:
            p.problem = 'Its name differs from that in the plugin database'
            return
        # (one without code is like one with data files only)
        p.code = any( ( p.dir / 'src' ).glob('*.cc') )
        pattern = 'data/*.ncmat'
        cmakefile = p.dir / 'CMakeLists.txt'
        if cmakefile.is_file():
            m = re.search( r'set\(\s*ncplugin_data_file_pattern\s+"([^"]*)"',
                           cmakefile.read_text( errors = 'replace' ) )
            pattern = m.group(1) if m else pattern
        try:
            found = list( p.dir.glob( pattern ) ) if pattern else []
        except ( ValueError, NotImplementedError ):
            found = []
    elif datadir.is_dir():
        found = datadir.iterdir()
    else:
        p.problem = 'The layout of its sources is not recognised'
        return
    inside = p.dir.resolve()
    p.files = sorted( f for f in found if f.is_file()
                      and f.resolve().is_relative_to( inside )
                      and re.fullmatch( r'[A-Za-z0-9][A-Za-z0-9_.+-]*', f.name )
                      and f.suffix != '.py' )
    if not p.code and not p.files:
        p.problem = 'It has neither code nor data files'

_no_time_left = 'the time for all plugins is used up'

def starts( blddir, plugins, option = '--test', timeout = 60,
            deadline = math.inf ):
    # Whether the module just built works with these plugins switched on: with
    # --test, whether their own test functions pass and the data files of the
    # last one load, with scattering components which add up, and with
    # --start=<file of the standard data library>, whether that material works
    # (see checkplugins.mjs). Gives None if so, and else why not. Without node
    # this can not be told, and is taken to be so. With --test, each data file
    # of the last one adds 10 s to the time allowed, which ends at the
    # deadline (in the time of time.monotonic) in any case.
    node = os.environ.get('EMSDK_NODE') or shutil.which('node')
    if not node:
        warn( 'The plugins were not tried out, as node was not found' )
        return None
    if option == '--test':
        timeout += 10 * len( plugins[-1].files )
    left = deadline - time.monotonic()
    if left <= 0:
        return _no_time_left
    # (a file of its own, as several can run at once)
    with tempfile.NamedTemporaryFile( 'w', suffix = '.json', dir = blddir,
                                      delete = False ) as fh:
        json.dump( { p.name: { 'code' : p.code,
                               'files' : { f.name: str(f) for f in p.files } }
                     for p in plugins }, fh )
    files = pathlib.Path( fh.name )
    cmd = [ node, str( wasmdir / 'checkplugins.mjs' ),
            str( blddir / 'ncrystal.mjs' ), str( files ), option,
            *( p.name for p in plugins ) ]
    print( '==>', ' '.join( cmd ), flush = True )
    try:
        res = subprocess.run( cmd, check = False,
                              timeout = min( timeout, left ),
                              stderr = subprocess.PIPE, text = True,
                              errors = 'replace' )
    except subprocess.TimeoutExpired:
        return ( f'it takes over {timeout} s' if timeout <= left
                 else _no_time_left )
    finally:
        files.unlink()
    if not res.returncode:
        return None
    print( res.stderr, end = '', flush = True )
    return why_failed( res.returncode, res.stderr )

def why_failed( code, stderr ):
    # Why checkplugins.mjs failed: as it told, or else (if node itself was
    # stopped) as far as can be seen.
    lines = stderr.splitlines()
    for start in ( 'checkplugins: ', 'FATAL ERROR: ' ):
        found = [ line for line in lines if line.startswith( start ) ]
        if found:
            return found[-1].removeprefix('checkplugins: ')
    return ( f'it was stopped by signal {-code}' if code < 0
             else f'it ended with exit code {code}' )

# Names of data segments and symbols from which Emscripten takes JavaScript
# (EM_JS, EM_ASM, EM_JS_DEPS, embind), see its tools/extract_metadata.py.
_js_names = re.compile( r'^\s*Name: ((?:__(?:start|stop)_)?'
                        r'em_(?:js|asm|lib_deps|embind)\b'
                        r'|__em_(?:js|lib_deps)_\S*)', re.MULTILINE )

def js_in_object( path ):
    # The name of something in an object file (or archive) from which
    # Emscripten takes JavaScript, else None.
    readobj = pathlib.Path( capture( 'em-config', 'LLVM_ROOT' ),
                            'llvm-readobj' )
    m = _js_names.search( capture( readobj, '--sections', '--symbols', path ) )
    return m and m.group(1)

def comparable_js( text ):
    # The JavaScript of a module as a list of its parts, without what also
    # differs between modules with the same JavaScript: the amount of static
    # data, the short names of imports and exports, and their order.
    text = re.sub( r'\b\d{5,}\b', 'N', text )
    text = re.sub( r'\bwasmExports\["\w{1,3}"\]', 'wasmExports[]', text )
    text = re.sub( r'([{,])\w{1,3}:', r'\1:', text )
    return sorted( re.split( r'[;{}]', text ) )

# Functions which plugins must not call, by what calling them means. C++
# names are demangled, and matched up to the first "(" or "<".
_forbidden_calls = {
    'Reads or writes files directly, not through NCrystal' : (
        'fopen', 'fopen64', 'freopen', 'open', 'open64', 'openat', 'creat',
        'remove', 'unlink', 'unlinkat', 'rename', 'renameat', 'mkdir',
        'mkdirat', 'rmdir', 'chdir', 'opendir', 'stat', 'lstat', 'access',
        'truncate', 'symlink', 'link', 'chmod',
        'std::__2::basic_filebuf', 'std::__2::basic_ifstream',
        'std::__2::basic_ofstream', 'std::__2::basic_fstream',
        'std::__2::__fs::filesystem::' ),
    'Runs other programs' : (
        'system', 'popen', 'execl', 'execlp', 'execle', 'execv', 'execvp',
        'execvpe', 'execve', 'fork', 'vfork', 'posix_spawn',
        'posix_spawnp' ),
    'Uses the network' : (
        'socket', 'connect', 'bind', 'listen', 'accept', 'getaddrinfo',
        'gethostbyname' ),
    'Loads libraries at run time' : ( 'dlopen', 'dlsym' ),
    'Makes system calls directly' : ( 'syscall', ),
}

def forbidden_call( symbol ):
    # What calling a function means, if plugins must not call it.
    name = re.split( r'[(<]', re.sub( r'^(vtable|VTT|typeinfo) for ', '',
                                      symbol ), maxsplit = 1 )[0]
    for what, names in _forbidden_calls.items():
        if any( name == n or ( n.endswith('::') and name.startswith( n ) )
                for n in names ):
            return what
    return None

def objects_of( plugin, blddir ):
    # Its compiled code.
    return sorted( blddir.joinpath( 'CMakeFiles', f'ncwebplugin_{plugin.name}'
                                    '.dir' ).rglob('*.o') )

def check_js_in_objects( plugins, blddir ):
    # Leaves out the plugins which bring JavaScript of their own.
    for p in plugins:
        for obj in objects_of( p, blddir ):
            found = js_in_object( obj )
            if found:
                p.problem = ( f'Its code has JavaScript in it ({found} in'
                              f' {obj.name.removesuffix(".o")})' )
                break

def check_calls( plugins, blddir ):
    # Leaves out the plugins with code which call functions they must not:
    # their compiled code tells, however the sources are written.
    nm = shutil.which('emnm')
    if not nm:
        raise SystemExit( 'ERROR: emnm (of Emscripten) not found' )
    for p in plugins:
        if p.problem or not p.code:
            continue
        for obj in objects_of( p, blddir ):
            out = capture( nm, '--undefined-only', '--just-symbol-name',
                           '-C', obj )
            found = [ ( w, sym ) for sym in out.splitlines()
                      if ( w := forbidden_call( sym ) ) ]
            if found:
                what, sym = found[0]
                src = obj.name.removesuffix('.o')
                p.problem = f'{what} ({sym} in {src})'
                break

def check_with_semgrep( plugins, workdir ):
    # Leaves out the plugins with code in which semgrep finds what the rules
    # in plugins_semgrep.yml forbid. It must see all files, as the compiler can
    # include any: so they are copied (but for the data of git) with ".src"
    # added to their names (so that none is an ignore file), as UTF-8 and with
    # an empty line on top (else those not in UTF-8, or which start like
    # binary files, are left out). An empty .semgrepignore stands for the
    # default one, which leaves out more.
    def copy( src, dst ):
        data = pathlib.Path( src ).read_bytes()
        try:
            data.decode()
        except UnicodeDecodeError:
            data = data.decode( 'latin-1' ).encode()
        pathlib.Path( dst + '.src' ).write_bytes( b'\n' + data )
    checked = [ p for p in plugins if p.code and not p.problem ]
    if workdir.exists():
        shutil.rmtree( workdir )
    workdir.mkdir( parents = True )
    workdir.joinpath('.semgrepignore').touch()
    for p in checked:
        shutil.copytree( p.dir, workdir / p.name, symlinks = True,
                         ignore = shutil.ignore_patterns('.git'),
                         copy_function = copy )
    if not shutil.which('semgrep'):
        raise SystemExit( 'ERROR: semgrep not found' )
    cmd = [ 'semgrep', 'scan', '--config',
            str( wasmdir / 'plugins_semgrep.yml' ),
            '--metrics=off', '--disable-version-check', '--no-git-ignore',
            '--disable-nosem',
            '--max-target-bytes=0', '--quiet', '--json', '.' ]
    print( '==>', ' '.join( cmd ), flush = True )
    res = subprocess.run( cmd, cwd = workdir, capture_output = True,
                          text = True, check = False )
    try:
        out = json.loads( res.stdout )
    except json.JSONDecodeError:
        out = None
    if res.returncode or not out or out.get('errors'):
        raise SystemExit( f'ERROR: semgrep failed: {res.stderr}'
                          f' {out and out.get("errors")}' )
    byname = { p.name : p for p in checked }
    for r in sorted( out['results'], key = lambda r: ( r['path'],
                                                       r['start']['line'] ) ):
        name, _, path = r['path'].partition('/')
        p = byname[name]
        if not p.problem:
            p.problem = ( f'{r["extra"]["message"]}'
                          f' ({path.removesuffix(".src")} line'
                          f' {r["start"]["line"] - 1})' )

def failing( plugins, problem_of, deadline = math.inf ):
    # The plugins which fail, and why. None do if all work together, and else
    # those are found by adding one at a time to those which work (until the
    # deadline). problem_of gives None for plugins which work together.
    why = problem_of( plugins )
    if why is None:
        return {}
    if len( plugins ) == 1:
        return { plugins[0] : why }
    kept, out = [], {}
    for p in plugins:
        why = ( f'It was not tried, as {_no_time_left}'
                if time.monotonic() > deadline else problem_of( [ *kept, p ] ) )
        if why is None:
            kept.append( p )
        else:
            out[p] = why
    return out

def test_timeout( strict ):
    # The time (s) allowed for the test functions of a plugin, besides that
    # for its data files (see starts).
    return 30 if strict else 60

# The time (s) allowed for all plugins together, so that slow ones do not use
# up that of the CI job: until all are linked, and in total. (Usually about 50 s
# and 210 s there, and the rest of the job takes about 5 of its 15 minutes.)
_time_to_link = 180
_time_in_total = 480

def build_module( plugins, bld, jobs, prefix, strict = False,
                  material = 'Al_sg225.ncmat' ):
    # Builds the module with the code of as many plugins as possible: a
    # plugin is left out if its code does not compile, link or start, if it
    # brings JavaScript, or if it does not pass its own test functions and the
    # checks of its data files (in time). With strict, also if it calls
    # functions it must not, and the time for tests is shorter. The material
    # is one in the module, to see that it works.
    blddir = bld / 'ncweb_bld'
    candidates = []
    js = None
    def configure( candidates, linked ):
        cmake_configure( wasmdir, blddir,
                         f'-DNCrystal_DIR={prefix}/lib/cmake/NCrystal',
                         '-DNCWEB_PLUGINS=' + ';'.join( f'{p.name}={p.dir}'
                                                        for p in candidates ),
                         '-DNCWEB_PLUGINS_LINKED=' + ';'.join( p.name for p
                                                               in linked ) )
    def setup_problem( candidates ):
        try:
            configure( candidates, [] )
        except subprocess.CalledProcessError:
            return 'Its code could not be set up for building'
        return None
    def module_problem( linked ):
        # Builds the module with these plugins.
        configure( candidates, linked )
        if not builds( blddir, jobs, timeout = 90 if linked else None ):
            return 'Its code could not be linked for the web'
        # (whatever way it got in, and before any of it is run)
        if linked and js != js_of_module():
            return 'Its code changes the JavaScript of the web module'
        why = starts( blddir, linked, f'--start={material}' )
        return why and f'Its code does not start in the web module: {why}'
    def js_of_module():
        return comparable_js( ( blddir / 'ncrystal.mjs' ).read_text() )
    def left( some ):
        leave_out_unmet( plugins )
        return [ p for p in some if not p.problem ]
    def keep_working( some, problem_of ):
        # Ends with a call of problem_of for just those which are kept.
        while found := failing( some, problem_of, start + _time_to_link ):
            for p, why in found.items():
                p.problem = why
            some = left( some )
        return some

    # First without plugins, as they are not to blame if that fails.
    why = module_problem( [] )
    if why:
        raise SystemExit( 'ERROR: The web module does not work, already'
                          f' without plugins. {why}' )
    js = js_of_module()

    start = time.monotonic()
    candidates = keep_working( left( p for p in plugins if p.code ),
                               setup_problem )
    # (all at once, past failures, and then one at a time to find those
    # which fail, which then only redoes what failed)
    targets = [ f'ncwebplugin_{p.name}' for p in candidates ]
    if targets:
        builds( blddir, jobs, *targets, keep_going = True, timeout = 90 )
    for p, t in zip( candidates, targets, strict = True ):
        if not builds( blddir, jobs, t, timeout = 20 ):
            p.problem = 'Its code could not be compiled for the web (in time)'
    # (also those which need one left out are not linked)
    linked = left( candidates )
    check_js_in_objects( linked, blddir )
    if strict:
        check_calls( linked, blddir )
    linked = left( linked )
    passed = []
    while True:
        linked = keep_working( linked, module_problem )
        # Each on its own, as when it is the only plugin in use, and several
        # at once. (Those which passed need not do so again when others are
        # left out of the module.)
        tested = [ p for p in plugins if not p.problem and p not in passed ]
        with concurrent.futures.ThreadPoolExecutor( os.cpu_count() ) as pool:
            found = list( pool.map(
                lambda p: starts( blddir, switched_on( p, plugins ),
                                  timeout = test_timeout( strict ),
                                  deadline = start + _time_in_total ),
                tested ) )
        for p, why in zip( tested, found, strict = True ):
            if why:
                p.problem = ( 'Its own test or the checks of its data files'
                              f' do not pass in the web module: {why}' )
            else:
                passed.append( p )
        if not any( found ):
            break
        linked = left( linked )

def switched_on( plugin, plugins ):
    # The plugins switched on to use one: those it needs and then itself, in
    # the order of the database (as on the website, which has those needed
    # first).
    return [ q for q in plugins if q in with_needs( plugin, plugins ) ]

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
        shutil.copy( p.dir / 'LICENSE', d / 'LICENSE' )
        p.licence = True

def write_licences( src, outdir ):
    if outdir.exists():
        shutil.rmtree( outdir )
    outdir.mkdir( parents = True )
    emroot = pathlib.Path( capture( 'em-config', 'EMSCRIPTEN_ROOT' ) )
    for name, d, files in ( ( 'NCrystal', src, ( 'LICENSE', 'NOTICE' ) ),
                            ( 'Emscripten', emroot, ( 'LICENSE', ) ) ):
        text = '\n\n'.join( d.joinpath(f).read_text().strip() for f in files )
        outdir.joinpath( name ).write_text( text + '\n' )

def main():
    args = parse_args()
    emversion = check_emscripten( args.emscripten )
    if shutil.which('ccache'):
        # Unchanged sources are then not compiled again. (the version of
        # Emscripten tells the compiler, wherever it is installed)
        os.environ.setdefault( 'EM_COMPILER_WRAPPER', 'ccache' )
        os.environ.setdefault( 'CCACHE_COMPILERCHECK', f'string:{emversion}' )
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
    # What the library is built from, so that --quick uses it only for the
    # same sources (else the build info would not tell what runs):
    stamp = json.dumps( { 'repo' : repo, 'commit' : commit,
                          'emscripten' : emversion,
                          'src' : str(src) if args.src else None,
                          'only' : args.only,
                          'hash' : hash_of_sources( src ),
                          'patches' : { p.name : hashlib.sha256(
                              p.read_bytes() ).hexdigest()
                                        for p in find_patches() } } )
    stampfile = prefix / 'ncweb_sources.json'
    quick = args.quick and prefix.joinpath('lib','cmake','NCrystal').is_dir()
    if quick and ( not stampfile.exists()
                   or stampfile.read_text() != stamp ):
        raise SystemExit( 'The NCrystal library of the earlier run is of'
                          ' other sources: run without --quick.' )
    for d in ( bld / 'ncweb_bld',
               *( [] if quick else [ prefix, bld / 'ncrystal_bld' ] ) ):
        if d.exists():
            shutil.rmtree( d )
    if not quick:
        cmake_configure( src / 'ncrystal_core', bld / 'ncrystal_bld',
                         f'-DCMAKE_INSTALL_PREFIX={prefix}',
                         '-DBUILD_SHARED_LIBS=OFF',
                         '-DNCRYSTAL_ENABLE_DATA=EMBED',
                         *( [ '-DNCRYSTAL_DATA_FILES=' + ';'.join( args.only ) ]
                            if args.only is not None else [] ),
                         '-DCMAKE_C_FLAGS=-fwasm-exceptions',
                         '-DCMAKE_CXX_FLAGS=-fwasm-exceptions' )
        cmake_build( bld / 'ncrystal_bld', args.jobs )
        run( 'cmake', '--install', bld / 'ncrystal_bld' )
        stampfile.write_text( stamp )

    plugins = [] if args.no_plugins else needs_first(
        read_plugin_database( src ) )
    if args.example_plugins:
        plugins = [ p for p in plugins if is_example( p ) ]
    if args.strict:
        for p in plugins:
            if not p.problem and not p.spdx:
                p.problem = ( 'The plugin database does not tell the SPDX id'
                              ' of its licence (spdx_license)' )
    fetch_plugins( plugins, src, repo, commit, bld / 'plugins_src' )
    if args.strict:
        check_with_semgrep( plugins, bld / 'semgrep' )
    build_module( plugins, bld, args.jobs, prefix, strict = args.strict,
                  **( { 'material' : args.only[0] } if args.only else {} ) )
    write_plugin_data( plugins, reporoot / 'web' / 'public' / 'plugins' )
    write_readme( args.only, reporoot / 'web' / 'public' )

    outdir = reporoot / 'web' / 'src' / 'engine' / 'generated'
    outdir.mkdir( parents = True, exist_ok = True )
    old = write_old( args.old_names, args.old, outdir / 'old' )
    for fn in ( 'ncrystal.mjs', 'ncrystal.wasm' ):
        shutil.copy( bld / 'ncweb_bld' / fn, outdir / fn )
    # The licences of what the module is made of, which the website passes on
    # (on its About page):
    write_licences( src, outdir / 'licences' )
    version = src.joinpath('VERSION').read_text().strip()
    info = { 'version' : version, 'repo' : repo, 'ref' : ref,
             'commit' : commit, 'emscripten' : emversion,
             'patches' : [ p.name for p in find_patches() ],
             'plugins' : [ p.info() for p in plugins ],
             'stdlib_only' : args.only,
             'stdlib_old' : old }
    outdir.joinpath('buildinfo.json').write_text( json.dumps(info, indent=2)
                                                  + '\n' )
    for p in plugins:
        if p.problem:
            warn( f'Plugin {p.name} is left out. {p.problem}.' )
        else:
            print( f'Plugin {p.name}:', ( 'code and ' if p.code else '' )
                   + f'{len(p.files)} data files' )
    if args.only is not None:
        print( 'Only the data files', ', '.join( args.only ) )
    if old:
        print( 'Old versions of', ', '.join( old ) )
    print( f'Wrote NCrystal {version} WebAssembly module to {outdir}' )
    if args.strict and any( p.problem for p in plugins ):
        raise SystemExit( '\n'.join( f'ERROR: Plugin {p.name}: {p.problem}.'
                                      for p in plugins if p.problem ) )

if __name__ == '__main__':
    main()
