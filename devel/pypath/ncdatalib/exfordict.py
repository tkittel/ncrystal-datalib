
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

"""Names of journals and conferences from the EXFOR dictionary.

The references of EXFOR entries are written in codes, e.g.
"(J,NP/A,133,410,196908)" for Nuclear Physics A 133, 410 (August 1969).
3rdparty/exfordict/codes.json holds the names of the journals and
conferences used in the cached EXFOR entries, taken from the JSON version of
the EXFOR dictionary of the IAEA, to write the references out in full.

The file is written by "ncdatalibtool fetch", not by hand. "ncdatalibtool
check" checks that it holds exactly the codes used, and "ncdatalibtool
upstream" that it is in sync with its source.
"""

import http.client
import re
import urllib.request

from .errors import DataError
from .jsonfmt import strict_loads, write_json
from .paths import exfordict_file

_url = ( 'https://raw.githubusercontent.com/IAEA-NDS/exfor_dictionary/main/'
         'src/exfor_dictionary/latest.json' )

# The dictionaries used, by the kind of reference whose code they name (J:
# journal; C and A: conference), and their numbers in the EXFOR dictionary:
_dictionaries = { 'journals' : '5', 'conferences' : '7' }
_kinds = { 'J' : 'journals', 'C' : 'conferences', 'A' : 'conferences' }

# Kinds of references written without a dictionary:
_reports = { 'R' : 'Report', 'S' : 'Report', 'P' : 'Progress report' }
_people = { 'T' : 'Thesis', 'W' : 'Private communication' }

def _parts( code ):
    # The parts of a reference code: one or more, joined by "=", each in
    # parentheses, e.g. "((P,A-1,20,1970)=(P,B-4,20,1970))". Each is a list
    # of its fields.
    code = code.strip()
    if code.startswith('((') and code.endswith('))'):
        code = code[1:-1]
    parts = re.findall( r'\(([^()]*(?:\([^()]*\)[^()]*)*)\)', code )
    if not parts or '='.join( f'({p})' for p in parts ) != code:
        raise DataError( f'unknown form of EXFOR reference: "{code}"' )
    return [ p.split(',') for p in parts ]

def used_codes( records ):
    """The dictionary codes used in the references of EXFOR records, as a
    set of (dictionary,code)."""
    used = set()
    for record in records:
        for ref in record['bib_record']['references']:
            for fields in _parts( ref['x4_code'] ):
                if fields[0] in _kinds and len( fields ) > 1:
                    used.add( ( _kinds[fields[0]], fields[1] ) )
    return used

def extract( upstream, used ):
    # The names of the given codes in the upstream dictionary.
    out = { name : {} for name in _dictionaries }
    for name, code in sorted( used ):
        try:
            entry = upstream['dictionaries'][_dictionaries[name]]['codes']
        except ( KeyError, TypeError ) as e:
            raise DataError( 'malformed EXFOR dictionary' ) from e
        if code not in entry:
            raise DataError( f'"{code}" not in the {name} of the EXFOR'
                             ' dictionary' )
        out[name][code] = entry[code]['description'].strip()
    return out

def download():
    try:
        with urllib.request.urlopen( _url, timeout = 60 ) as fh:
            return strict_loads( fh.read() )
    except ( OSError, ValueError, http.client.HTTPException ) as e:
        raise DataError( f'Could not download {_url}: {e}' ) from e

def fetch( records ):
    """Writes the names of the codes used in the given EXFOR records."""
    write_json( exfordict_file, extract( download(), used_codes( records ) ) )
    print( f'Wrote {exfordict_file.name}' )

def load():
    if not exfordict_file.is_file():
        raise DataError( f'{exfordict_file.name} is missing (run'
                         ' "ncdatalibtool fetch --update")' )
    return strict_loads( exfordict_file.read_text() )

def check( records ):
    """Problems of the cached names: codes used which are missing, or codes
    which are not used."""
    names = load()
    have = { ( n, c ) for n in _dictionaries for c in names.get( n, {} ) }
    used = used_codes( records )
    problems = []
    if used - have:
        problems.append( 'EXFOR dictionary codes used but missing in'
                         f' {exfordict_file.name}: {sorted(used-have)}' )
    if have - used:
        problems.append( f'EXFOR dictionary codes in {exfordict_file.name}'
                         f' which are not used: {sorted(have-used)}' )
    return problems

def check_upstream( records ):
    if extract( download(), used_codes( records ) ) != load():
        return [ f'{exfordict_file.name} differs from upstream' ]
    return []

def _year( date ):
    # The year of a date of EXFOR: YYYY, YYYYMM or YYYYMMDD, or with only
    # the last two digits of the year (YY, YYMM, YYMMDD) for 1900-1999.
    if not re.fullmatch( r'\d{2}|\d{4}|\d{6}|\d{8}', date ):
        return None
    if len( date ) in ( 4, 6, 8 ) and date[:2] in ( '19', '20' ) and (
            len( date ) != 6 or int( date[4:6] ) <= 12 ):
        return date[:4]
    return '19' + date[:2]

def _where( vol, page ):
    return ''.join( [ f', vol. {vol}' if vol else '',
                      f', p. {page}' if page else '' ] )

def _text( fields, names ):
    kind, *rest = fields
    year = _year( rest[-1] ) if rest else None
    when = f' ({year})' if year else ''
    if kind == 'J' and len( rest ) >= 3:
        code, *mid, _ = rest
        issue = [ m for m in mid if m.startswith('(') ]
        vol, page = ( [ m for m in mid if not m.startswith('(') ] + [ '' ] )[:2]
        name = names['journals'][code]
        return f'{name} {vol}{issue[0] if issue else ""}, {page}{when}'
    if kind in ( 'C', 'A' ) and len( rest ) >= 2:
        # (the volume is optional, and comes before the page)
        code, *mid, _ = rest
        vol, page = mid[-2:] if len( mid ) > 1 else ( '', ''.join( mid ) )
        return names['conferences'][code] + _where( vol, page ) + when
    if kind in _reports and len( rest ) >= 2:
        code, *mid, _ = rest
        page = next( ( m for m in reversed( mid ) if m ), '' )
        return f'{_reports[kind]} {code}' + _where( '', page ) + when
    if kind in _people and len( rest ) >= 2:
        name = next( ( m for m in rest[:-1] if m ), '' )
        return f'{_people[kind]}, {name}{when}'
    return None

def text( code, names ):
    """A reference code written out in full (as it is, if of an unknown
    kind), e.g. "Nuclear Physics, Section A 133, 410 (1969)"."""
    parts = []
    for fields in _parts( code ):
        written = _text( fields, names )
        parts.append( written or ','.join( fields ) )
    return ' = '.join( parts )
