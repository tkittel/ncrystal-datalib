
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

Measurements which are not in EXFOR are kept in one hand-edited JSON file
per data set, named after its ID (lower case letters, digits and
underscores, e.g. first author, year and material):

  {
   "id": "author2000_al",
   "reference": {
    "authors": ["A.Author", "B.Author"],
    "title": "Title of the publication",
    "publication": "A Journal 1 (2000) 2-3",
    "year": 2000,
    "doi": "10.1234/5678",
    "url": "https://example.org/"
   },
   "origin": "What was measured, and how the values were obtained.",
   "terms": "CC-BY-4.0",
   "licence_stated_at": "https://example.org/",
   "communication": {"by": "A.Author", "year": 2026},
   "internal_note": "Notes for developers, never shown on the website.",
   "series": [
    {
     "temperature_K": 293.0,
     "energy_eV": [0.001, 0.002],
     "xs_barn": [3.0, 2.0],
     "xs_err_barn": [0.1, 0.2]
    }
   ]
  }

- "reference" needs "doi" or "url". It can only be left out with the terms
  "personal-communication".
- "terms" and "licence_stated_at" are as in provenance.json (see
  provenance.py).
- "communication" notes that an author gave the values for use here. It is
  needed with the terms "personal-communication", and optional otherwise.
- "series" has one item per sample temperature. "temperature_K" and
  "xs_err_barn" can be left out if not known.
- Values are kept as published, e.g. per molecule. Conversion to values per
  atom is done where the data is used ("divide_by" in validation/).
"""

import json
import math
import re

from . import provenance, terms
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

def _reference( ref ):
    ref = dict( ref )
    authors = ref.pop( 'authors', None )
    if not ( isinstance( authors, list ) and authors
             and all( isinstance( a, str ) for a in authors ) ):
        raise DataError( 'missing or invalid "authors"' )
    provenance.text( ref, 'title' )
    provenance.text( ref, 'publication' )
    _year( ref )
    if not any( [ provenance.text( ref, 'doi', optional = True ),
                  provenance.text( ref, 'url', optional = True ) ] ):
        raise DataError( 'reference needs "doi" or "url"' )
    no_more( ref, 'reference' )

def _year( table ):
    year = table.pop( 'year', None )
    if not isinstance( year, int ) or isinstance( year, bool ):
        raise DataError( 'missing or invalid "year"' )

def _terms( rest ):
    # The terms under which the values are kept (see terms.py). Values given
    # by one of their authors need who and when (which can also be noted
    # with other terms). Otherwise the publication must be given.
    kind, _ = provenance.take_terms( rest )
    comm = rest.pop( 'communication', None )
    if kind == 'personal-communication' and comm is None:
        raise DataError( '"communication" is needed for a personal'
                         ' communication' )
    if comm is not None:
        comm = dict( comm ) if isinstance( comm, dict ) else {}
        provenance.text( comm, 'by' )
        _year( comm )
        no_more( comm, 'communication' )
    if kind != 'personal-communication' and 'reference' not in rest:
        raise DataError( 'missing "reference"' )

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
        _terms( rest )
        if 'reference' in rest:
            _reference( rest.pop( 'reference' ) or {} )
        provenance.text( rest, 'origin' )
        provenance.text( rest, 'internal_note', optional = True )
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
    except ( DataError, ValueError, TypeError, AttributeError ) as e:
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
    ref = record.get('reference')
    comm = record.get('communication')
    pubs = []
    if ref:
        pubs.append( { 'text' : ref['publication'], 'doi' : ref.get('doi'),
                       'note' : '' } )
    doi = ref and ref.get('doi')
    return {
        'library' : name,
        'id' : record['id'],
        'title' : ref['title'] if ref else '',
        'authors' : ref['authors'] if ref else [ comm['by'] ],
        'year' : str( ( ref or comm )['year'] ),
        'publications' : pubs,
        'updated' : None,
        'url' : ( f'https://doi.org/{doi}' if doi
                  else ref['url'] if ref else None ),
        'origin' : record['origin'],
        'terms' : terms.describe( record['terms'],
                                  stated_at = record.get('licence_stated_at'),
                                  by = comm and comm['by'],
                                  year = comm and comm['year'] ),
    }
