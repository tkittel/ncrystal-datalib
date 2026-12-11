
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

"""Provenance of the data in 3rdparty/, and the files allowed there.

Each folder holds a provenance.json with the origin of its data and the
terms under which it is kept (see terms.py), except literature/, whose files
each state their own (see literature.py):

  {
   "origin": {"text": "What the data is and where it comes from.",
              "url": "https://example.org/"},
   "terms": "CC-BY-4.0",
   "licence_stated_at": "https://example.org/",
   "internal_note": "Notes for developers, never shown on the website."
  }

"licence_stated_at" is the address at which the licence of the data is
stated, given exactly when the terms are a licence. Unknown keys and files
not listed in FOLDERS are errors.
"""

import re

from . import terms as _terms
from .errors import DataError, no_more
from .jsonfmt import strict_loads
from .paths import thirdparty_dir

# The files allowed in each folder (exact names, or patterns):
FOLDERS = {
    'exfor' : [ 'provenance.json', re.compile( r'[0-9A-Z]{5}[0-9]{3}\.json' ) ],
    'exfordict' : [ 'provenance.json', 'codes.json', 'LICENSE' ],
    'literature' : [ re.compile( r'(?!provenance\.)[a-z0-9_]+\.json' ) ],
    'wikidata' : [ 'provenance.json', 'covalent_radii.json' ],
}

def text( table, key, *, optional = False ):
    """Takes a non-empty text from a table."""
    value = table.pop( key, None )
    if value is None and optional:
        return None
    if not isinstance( value, str ) or not value.strip():
        raise DataError( f'missing or invalid "{key}"' )
    return value

def take_terms( table ):
    """Takes "terms" and "licence_stated_at" from a table, and checks them."""
    terms = text( table, 'terms' )
    _terms.check( terms )
    stated_at = text( table, 'licence_stated_at', optional = True )
    if _terms.is_licence( terms ) != ( stated_at is not None ):
        raise DataError( '"licence_stated_at" is needed for a licence, and'
                         ' only then' )
    return terms, stated_at

def load( folder ):
    """The checked contents of the provenance.json of a folder."""
    path = thirdparty_dir / folder / 'provenance.json'
    try:
        data = strict_loads( path.read_text() )
        rest = dict( data )
        origin = rest.pop( 'origin', None )
        origin = dict( origin ) if isinstance( origin, dict ) else {}
        text( origin, 'text' )
        text( origin, 'url' )
        no_more( origin, 'origin' )
        take_terms( rest )
        text( rest, 'internal_note', optional = True )
        no_more( rest, 'file' )
    except ( OSError, ValueError, TypeError, DataError ) as e:
        raise DataError( f'3rdparty/{folder}/provenance.json: {e}' ) from e
    return data

def _allowed( name, allowed ):
    return any( name == a if isinstance( a, str ) else a.fullmatch( name )
                for a in allowed )

def check():
    """The problems with the files in 3rdparty/ and their provenance."""
    def unexpected( folder, allowed ):
        where = f'3rdparty/{folder}/' if folder else '3rdparty/'
        return [ f'not allowed in {where}: {p.name}'
                 for p in sorted( ( thirdparty_dir / folder ).iterdir() )
                 if not allowed( p ) ]
    problems = unexpected( '', lambda p : p.name in FOLDERS and p.is_dir() )
    for folder, allowed in FOLDERS.items():
        if 'provenance.json' in allowed:
            try:
                load( folder )
            except DataError as e:
                problems.append( str( e ) )
        if ( thirdparty_dir / folder ).is_dir():
            problems += unexpected( folder, lambda p, a = allowed : (
                p.is_file() and _allowed( p.name, a ) ) )
    return problems
