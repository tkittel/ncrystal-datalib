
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

"""Command line interface of ncdatalibtool."""

import argparse
import contextlib

from . import (
    defs,
    exfor,
    exfordict,
    literature,
    provenance,
    radii,
    repochecks,
    sitedata,
)
from .errors import DataError, DownloadError, within
from .paths import datafiles_dir

def _series( source, dataid ):
    return source.series( source.load( dataid ) )

def _plots( matdef ):
    # The plots, with where they are for messages.
    return [ ( f'{matdef.material}: plot {i}', p )
             for i, p in enumerate( matdef.plots, 1 ) ]

def _data( matdef ):
    # The data sets of the plots, with where they are and their plot.
    return [ ( f'{where}: data {j}', plot, d )
             for where, plot in _plots( matdef )
             for j, d in enumerate( plot.data, 1 ) ]

def _check_extra_temperatures( matdef ):
    # Each extra temperature of a data set is that of a series of it.
    for where, _, d in _data( matdef ):
        series = _series( defs.sources[d.source], d.id )
        for t in d.extra_temperatures:
            if not any( s.temperature is not None
                        and abs( t - s.temperature ) < 1 for s in series ):
                raise DataError( f'{where}: no series of {d.id} at the extra'
                                 f' temperature {t:g} K' )

def _check_quantities( matdef ):
    # The data of each plot is of a quantity it shows.
    for where, plot, d in _data( matdef ):
        with within( where ):
            sitedata.data_quantity( plot.kind, d, plot.directions )
    for where, plot in _plots( matdef ):
        with within( where ):
            sitedata.check_directions( plot )

def _shown( plot, datafiles = () ):
    # The number of curves and series of data shown by default: also those of
    # the data files of the material (counted for each entry of cfg), and of
    # densities of states.
    rules = defs.plot_kinds[plot.kind]
    if rules.data_only:
        return sum( not d.extra for d in plot.data )
    data = [ ( d, s ) for d in plot.data
             for s in _series( defs.sources[d.source], d.id ) ]
    # (at least one, also without data)
    per_cfg = max( 1, len( { rules.curve_key( d, s ) for d, s in data } ) )
    return ( len( plot.cfg ) * per_cfg
             * ( 1 + sum( not d.extra for d in datafiles ) )
             + sum( len( f.parts ) if rules.per_atom else 1
                    for f in plot.from_vdos if not f.extra )
             + sum( not ( d.extra or d.is_extra_temperature( s.temperature ) )
                    for d, s in data ) )

def _check_shown( matdef ):
    # Plots show at most their limit by default.
    for where, plot in _plots( matdef ):
        n = _shown( plot, matdef.datafiles )
        limit = plot.max_shown or defs.default_max_shown
        if n > limit:
            raise DataError(
                f'{where}: {n} curves and series of measured data shown by'
                f' default, more than {limit}: see "Many curves in one plot"'
                f' in validation/README.md' )

def _check_vdos_and_datafiles( matdef ):
    # The densities of states of "from_vdos" are literature data of them with
    # one series, and the data files of "[[datafile]]" are there.
    for where, plot in _plots( matdef ):
        for v in ( v for f in plot.from_vdos for v in f.parts ):
            record = literature.load( v.id )
            if literature.quantity( record ) != 'dos':
                raise DataError( f'{where}: {v.id} in "from_vdos" is not of'
                                 f' quantity "dos"' )
            if len( literature.series( record ) ) != 1:
                raise DataError( f'{where}: {v.id} in "from_vdos" has more'
                                 f' than one series' )
    for d in matdef.datafiles:
        if d.literature and literature.quantity(
                literature.load( d.literature ) ) is not None:
            raise DataError( f'{matdef.material}: {d.literature} has no data'
                             f' file' )
        if d.file and not ( datafiles_dir / d.file ).is_file():
            raise DataError( f'{matdef.material}: no data file'
                             f' validation/datafiles/{d.file}' )

def _check_datafiles_used( matdefs ):
    # Only the data files referred to are in validation/datafiles/.
    used = set( defs.datafile_names( matdefs ) )
    found = ( { p.name for p in datafiles_dir.iterdir() }
              if datafiles_dir.is_dir() else set() )
    return [ f'not used in validation/: validation/datafiles/{n}'
             for n in sorted( found - used ) ]

def _check_data():
    # Checks which need no network: definitions are valid, and the cache
    # holds exactly the data they refer to, in a form which can be used.
    # Returns a list of problems.
    problems = []
    def attempt( func, *args ):
        try:
            return func( *args )
        except DataError as e:
            problems.append( str( e ) )
    matdefs = [ attempt( defs.load_file, f ) for f in defs.files() ]
    # (data only used by definitions which failed would seem unused)
    all_loaded = None not in matdefs
    matdefs = [ m for m in matdefs if m ]
    counts = []
    for key, source in defs.sources.items():
        needed = set( defs.data_ids( matdefs, key ) )
        cached = set( source.cached_ids() )
        if needed - cached:
            problems.append( f'{source.name} data referred to but missing in'
                             f' 3rdparty/{key}/: {sorted(needed-cached)}' )
        if all_loaded and cached - needed:
            problems.append( f'{source.name} data in 3rdparty/{key}/ which'
                             f' is not used: {sorted(cached-needed)}' )
        for dataid in sorted( needed & cached ):
            attempt( _series, source, dataid )
        counts.append( f'{len(needed)} data sets from {source.name}' )
    for m in matdefs:
        attempt( _check_extra_temperatures, m )
        attempt( _check_quantities, m )
        attempt( _check_shown, m )
        attempt( _check_vdos_and_datafiles, m )
    if all_loaded:
        problems += _check_datafiles_used( matdefs )
    records = [ attempt( exfor.load, i ) for i in exfor.cached_ids() ]
    if None not in records:
        problems += attempt( exfordict.check, records ) or []
    radii_data = attempt( radii.load )
    problems += provenance.check()
    print( f'Checked {len(matdefs)} materials using '
           + ' and '.join( counts ) )
    if radii_data:
        print( f'Checked the radii of {len(radii_data["radii"])} elements' )
    return problems

def _checks():
    # All checks, by name: the data first, then the files of the repository.
    return { 'data': _check_data, **repochecks.checks }

def _check_all( names, negate ):
    available = _checks()
    unknown = [ n for n in names if n not in available ]
    if unknown:
        raise DataError( f'Unknown checks: {", ".join( unknown )} (available:'
                         f' {", ".join( available )})' )
    chosen = [ n for n in available
               if ( n in names ) != negate ] if names else list( available )
    failed = []
    for name in chosen:
        print( f'>>> {name}' )
        try:
            problems = available[name]()
        except DataError as e:
            problems = [ str( e ) ]
        for p in problems:
            print( f'  {p}' )
        if problems:
            failed.append( name )
    if failed:
        raise DataError( f'Problems found by: {", ".join( failed )}' )
    print( f'All {len( chosen )} checks passed: {", ".join( chosen )}' )

def _names_complete( records ):
    # Whether the names of the journals and conferences are those needed.
    with contextlib.suppress( DataError ):
        return not exfordict.check( records )
    return False

def _fetch( update ):
    needed = set( defs.data_ids( defs.load_all(), 'exfor' ) )
    if not update:
        needed -= set( exfor.cached_ids() )
    exfor.fetch( needed )
    # (also if an earlier fetch was interrupted before writing the names)
    records = [ exfor.load( i ) for i in exfor.cached_ids() ]
    if update or not _names_complete( records ):
        exfordict.fetch( records )
    elif not needed:
        print( 'Nothing to fetch' )

def _upstream_problems():
    ids = exfor.cached_ids()
    yield from exfor.check_upstream( ids )
    try:
        records = [ exfor.load( i ) for i in ids ]
        yield from map( DataError, exfordict.check_upstream( records ) )
    except DataError as e:
        yield e

def _upstream():
    differences = failures = 0
    for p in _upstream_problems():
        # (at once, so that they are seen whatever happens later)
        print( p, flush = True )
        if isinstance( p, DownloadError ):
            failures += 1
        else:
            differences += 1
    messages = []
    if differences:
        messages.append( f'{differences} differences from upstream. If they'
                         ' are as expected, update the cache with'
                         ' "ncdatalibtool fetch --update"' )
    if failures:
        messages.append( f'{failures} downloads failed because of the network'
                         ' or the server, so not all was compared: try again'
                         ' later' )
    if messages:
        raise DataError( '\n'.join( messages ) )
    print( 'The cache is in sync with upstream' )

def main():
    parser = argparse.ArgumentParser( prog = 'ncdatalibtool',
                                      description = 'Developer tool of the'
                                      ' ncrystal-datalib repository.' )
    sub = parser.add_subparsers( dest = 'mode', required = True )
    p = sub.add_parser( 'check', help = 'run all checks, or those named'
                        ' (needs no network; use before committing)' )
    p.add_argument( 'names', nargs = '*', metavar = 'CHECK',
                    help = 'a check to run (see --list)' )
    p.add_argument( '-n', '--negate', action = 'store_true',
                    help = 'run all checks except those named' )
    p.add_argument( '-l', '--list', action = 'store_true',
                    help = 'list the checks' )
    p = sub.add_parser( 'fetch', help = 'download data referred to by the'
                        ' validation definitions but missing in the cache' )
    p.add_argument( '--update', action = 'store_true',
                    help = 'download all data again, also if cached' )
    sub.add_parser( 'upstream', help = 'check that the cached data is'
                    ' in sync with upstream' )
    sub.add_parser( 'radii', help = 'download the covalent radii of the'
                    ' elements from Wikidata' )
    sub.add_parser( 'sitedata', help = 'write the validation data for the'
                    ' website to web/public/validation/' )
    args = parser.parse_args()
    try:
        if args.mode == 'check' and args.list:
            print( '\n'.join( _checks() ) )
        elif args.mode == 'check':
            _check_all( args.names, args.negate )
        elif args.mode == 'fetch':
            _fetch( args.update )
        elif args.mode == 'upstream':
            _upstream()
        elif args.mode == 'radii':
            radii.fetch()
            print( f'Wrote {radii.radii_file}' )
        elif args.mode == 'sitedata':
            problems = _check_data()
            if problems:
                raise DataError( '\n'.join( problems ) )
            sitedata.write( sitedata.of_build( defs.load_all() ) )
            print( f'Wrote {sitedata.sitedata_dir}' )
    except DataError as e:
        raise SystemExit( f'ERROR: {e}' ) from e
