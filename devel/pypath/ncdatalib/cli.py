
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

from . import defs, exfor, radii, repochecks, sitedata
from .errors import DataError

def _check():
    # Checks which need no network: definitions are valid, and the cache
    # holds exactly the data they refer to, in a form which can be used.
    matdefs = defs.load_all()
    counts = []
    for key, source in defs.sources.items():
        needed = set( defs.data_ids( matdefs, key ) )
        cached = set( source.cached_ids() )
        if needed - cached:
            raise DataError( f'{source.name} data referred to but missing in'
                             f' 3rdparty/{key}/: {sorted(needed-cached)}' )
        if cached - needed:
            raise DataError( f'{source.name} data in 3rdparty/{key}/ which is'
                             f' not used: {sorted(cached-needed)}' )
        for dataid in sorted( needed ):
            source.series( source.load( dataid ) )
        counts.append( f'{len(needed)} data sets from {source.name}' )
    print( f'Checked {len(matdefs)} materials using '
           + ' and '.join( counts ) )
    print( f'Checked the radii of {len(radii.load()["radii"])} elements' )
    return matdefs

def _checks():
    # All checks, by name: the data first, then the files of the repository.
    return { 'data': _check, **repochecks.checks }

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
        problems = available[name]() if name != 'data' else _check() and []
        for p in problems:
            print( f'  {p}' )
        if problems:
            failed.append( name )
    if failed:
        raise DataError( f'Problems found by: {", ".join( failed )}' )
    print( f'All {len( chosen )} checks passed: {", ".join( chosen )}' )

def _fetch( update ):
    needed = set( defs.data_ids( defs.load_all(), 'exfor' ) )
    if not update:
        needed -= set( exfor.cached_ids() )
    exfor.fetch( needed )
    if not needed:
        print( 'Nothing to fetch' )

def _upstream():
    problems = exfor.check_upstream( exfor.cached_ids() )
    for p in problems:
        print( p )
    if problems:
        raise DataError( f'{len(problems)} differences from upstream. If'
                         ' they are as expected, update the cache with'
                         ' "ncdatalibtool fetch --update"' )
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
            sitedata.write( _check() )
            print( f'Wrote {sitedata.sitedata_dir}' )
    except DataError as e:
        raise SystemExit( f'ERROR: {e}' ) from e
