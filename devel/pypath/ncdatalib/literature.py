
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

"""Data from publications in 3rdparty/literature/.

Measurements which are not available from a data library are kept in one
hand-edited JSON file per data set, named after its ID. See the README.md
file of that directory for the format.
"""

import json
import math
import re

from .errors import DataError, no_more
from .normalise import Series
from .paths import literature_dir

name = 'literature'

def check_id( dataid ):
    if not re.fullmatch( '[a-z0-9_]+', dataid ):
        raise DataError( f'Invalid ID of literature data: "{dataid}"' )

def cache_path( dataid ):
    check_id( dataid )
    return literature_dir / f'{dataid}.json'

def cached_ids():
    return sorted( f.stem for f in literature_dir.glob('*.json') )

def _text( table, key, *, optional = False ):
    value = table.pop( key, None )
    if value is None and optional:
        return None
    if not isinstance( value, str ) or not value.strip():
        raise DataError( f'missing or invalid "{key}"' )
    return value

def _is_number( v, *, positive = False ):
    # (bool is a subclass of int, but not a number here)
    return ( isinstance( v, ( int, float ) ) and not isinstance( v, bool )
             and math.isfinite( v ) and ( v > 0 or not positive ) )

def _numbers( table, key, n = None, *, optional = False, positive = False ):
    value = table.pop( key, None )
    if value is None and optional:
        return None
    if not ( isinstance( value, list ) and value
             and all( _is_number( v, positive = positive ) for v in value )
             and len( value ) == ( n or len( value ) ) ):
        raise DataError( f'missing or invalid "{key}"' )
    return [ float( v ) for v in value ]

def load( dataid ):
    # The validated contents of the file of a data set.
    path = cache_path( dataid )
    if not path.is_file():
        raise DataError( f'No literature data with ID "{dataid}"' )
    try:
        data = json.loads( path.read_text() )
        rest = dict( data )
        if rest.pop( 'id', None ) != dataid:
            raise DataError( '"id" must be the name of the file' )
        ref = dict( rest.pop( 'reference', None ) or {} )
        authors = ref.pop( 'authors', None )
        if not ( isinstance( authors, list ) and authors
                 and all( isinstance( a, str ) for a in authors ) ):
            raise DataError( 'missing or invalid "authors"' )
        _text( ref, 'title' )
        _text( ref, 'publication' )
        year = ref.pop( 'year', None )
        if not isinstance( year, int ) or isinstance( year, bool ):
            raise DataError( 'missing or invalid "year"' )
        if not any( [ _text( ref, 'doi', optional = True ),
                      _text( ref, 'url', optional = True ) ] ):
            raise DataError( 'reference needs "doi" or "url"' )
        no_more( ref, 'reference' )
        _text( rest, 'origin' )
        _text( rest, 'licence' )
        series = rest.pop( 'series', None )
        if not isinstance( series, list ) or not series:
            raise DataError( 'missing or invalid "series"' )
        for s in map( dict, series ):
            t = s.pop( 'temperature_K', None )
            if not ( t is None or _is_number( t, positive = True ) ):
                raise DataError( 'invalid "temperature_K"' )
            n = len( _numbers( s, 'energy_eV', positive = True ) )
            _numbers( s, 'xs_barn', n )
            _numbers( s, 'xs_err_barn', n, optional = True )
            no_more( s, 'series' )
        no_more( rest, 'file' )
    except ( DataError, ValueError, TypeError ) as e:
        raise DataError( f'{path.name}: {e}' ) from e
    return data

def series( record ):
    # The measurements of a data set (a list of normalise.Series).
    return [ Series( temperature = s.get('temperature_K'),
                     ekin = s['energy_eV'], xs = s['xs_barn'],
                     xs_err = s.get('xs_err_barn') )
             for s in record['series'] ]

def describe( record ):
    # Where a data set comes from, for the website.
    ref = record['reference']
    doi = ref.get('doi')
    return {
        'library' : name,
        'id' : record['id'],
        'title' : ref['title'],
        'authors' : ref['authors'],
        'year' : str( ref['year'] ),
        'reference' : ref['publication'],
        'doi' : doi,
        'updated' : None,
        'url' : f'https://doi.org/{doi}' if doi else ref['url'],
        'origin' : f"{record['origin']} {record['licence']}",
    }
