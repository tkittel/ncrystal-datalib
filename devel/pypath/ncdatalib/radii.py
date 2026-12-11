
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

"""The covalent radii of the elements in 3rdparty/wikidata/.

The radii are those which Wikidata holds for the chemical elements, and
serve to draw atoms in sizes which tell them apart: they are not used for
any physics. Elements without a value in Wikidata are not in the file.

The file is written by "ncdatalibtool radii", not by hand. Wikidata can be
edited by anyone, so look at the changes when running the command again.
"""

import datetime
import http.client
import json
import urllib.parse
import urllib.request

from .errors import DataError
from .jsonfmt import write_json
from .paths import radii_file

_endpoint = 'https://query.wikidata.org/sparql'

# Items with an atomic number (P1086) and an element symbol (P246), and
# the values of their covalent radius (P14937) with units.
_query = """
SELECT ?z ?symbol ?value ?unit WHERE {
  ?element wdt:P1086 ?z ; wdt:P246 ?symbol ; p:P14937 ?statement .
  ?statement psv:P14937 ?node .
  ?node wikibase:quantityAmount ?value ; wikibase:quantityUnit ?unit .
}
"""

# The unit of the values (the Wikidata item of the picometre).
_picometre = 'http://www.wikidata.org/entity/Q192274'

def download():
    # The reply of Wikidata to the query.
    url = _endpoint + '?' + urllib.parse.urlencode( { 'query' : _query,
                                                      'format' : 'json' } )
    req = urllib.request.Request( url, headers = {
        'User-Agent' : 'ncdatalibtool' } )
    try:
        with urllib.request.urlopen( req, timeout = 120 ) as fh:
            return json.load( fh )
    except ( OSError, ValueError, http.client.HTTPException ) as e:
        raise DataError( f'Could not query Wikidata: {e}' ) from e

def extract( reply ):
    """The radius (pm) of each element in a reply of Wikidata, by element
    symbol and ordered by atomic number. Where Wikidata holds several values
    for an element (e.g. for different bonds), their mean is used."""
    values = {}
    try:
        for row in reply['results']['bindings']:
            if row['unit']['value'] != _picometre:
                raise DataError( 'Radius from Wikidata with unexpected unit:'
                                 f' {row}' )
            key = ( int( float( row['z']['value'] ) ), row['symbol']['value'] )
            values.setdefault( key, set() ).add(
                float( row['value']['value'] ) )
    except ( KeyError, TypeError, ValueError ) as e:
        raise DataError( 'Malformed reply from Wikidata'
                         f' ({type(e).__name__}: {e})' ) from e
    symbols = [ symbol for _, symbol in values ]
    if len( set( symbols ) ) != len( symbols ):
        raise DataError( 'Element symbols from Wikidata are not unique' )
    return { symbol : round( sum( v ) / len( v ), 3 )
             for ( _, symbol ), v in sorted( values.items() ) }

def _check( data ):
    # Fails unless data has the form of the contents of the file.
    radii = data.get( 'radii' ) if isinstance( data, dict ) else None
    if not isinstance( radii, dict ) or len( radii ) < 90:
        raise DataError( 'too few radii' )
    for symbol, r in radii.items():
        if not ( symbol.isalpha() and symbol.istitle() and len( symbol ) < 3
                 and isinstance( r, ( int, float ) ) and 10 < r < 400 ):
            raise DataError( f'bad entry for "{symbol}"' )

def load():
    """The contents of the file, after checking its form."""
    try:
        data = json.loads( radii_file.read_text() )
    except ( OSError, ValueError ) as e:
        raise DataError( f'Could not read {radii_file}: {e}' ) from e
    try:
        _check( data )
    except DataError as e:
        raise DataError( f'{radii_file}: {e}' ) from e
    return data

def fetch():
    """Downloads the radii, and writes them to the file."""
    data = {
        'retrieved' : datetime.date.today().isoformat(),
        'unit' : 'pm',
        'radii' : extract( download() ),
    }
    try:
        _check( data )
    except DataError as e:
        raise DataError( f'Data from Wikidata: {e}' ) from e
    radii_file.parent.mkdir( exist_ok = True )
    write_json( radii_file, data )
