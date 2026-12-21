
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

"""Cache of data from the EXFOR library in 3rdparty/exfor/.

The data is taken from the JSON files of the IAEA-NDS/exfor_json repository
on GitHub, with one file per EXFOR entry. An EXFOR subentry is identified by
8 characters: the 5 characters of its entry, and its 3 digit number in that
entry. For each subentry used, the cache holds a JSON file with the parts of
the upstream file concerning that subentry, with unchanged contents.

The files are not edited by hand: "ncdatalibtool fetch" downloads those
missing, "fetch --update" all again, and "ncdatalibtool upstream" compares
them with upstream. A scheduled job (.github/workflows/upstream.yml) runs
the comparison. When entries are revised, look at what changed before
updating. GitHub turns scheduled jobs off after 60 days without activity in
a repository, so check now and then that it still runs.
"""

import http.client
import re
import urllib.request

from . import exfordict, normalise, provenance, terms
from .errors import DataError
from .jsonfmt import strict_loads, write_json
from .paths import exfor_dir

name = 'EXFOR'

_url = ( 'https://raw.githubusercontent.com/IAEA-NDS/exfor_json/main/json/'
         '{prefix}/{entry}.json' )
_browse_url = ( 'https://github.com/IAEA-NDS/exfor_json/blob/main/json/'
                '{prefix}/{entry}.json' )

def check_id( subent ):
    if not re.fullmatch( '[0-9A-Z]{5}[0-9]{3}', subent ):
        raise DataError( f'Invalid EXFOR subentry ID: "{subent}"' )

def browse_url( subent ):
    # Address at which a person can look at the upstream data.
    return _browse_url.format( prefix = subent[:3], entry = subent[:5] )

def download_entry( entry ):
    # The upstream data of an EXFOR entry.
    url = _url.format( prefix = entry[:3], entry = entry )
    try:
        with urllib.request.urlopen( url, timeout = 60 ) as fh:
            return strict_loads( fh.read() )
    except ( OSError, ValueError, http.client.HTTPException ) as e:
        raise DataError( f'Could not download {url}: {e}' ) from e

def extract( entrydata, subent ):
    # The parts of the upstream data of an entry which concern a subentry.
    # Subentry 001 holds what is common to all subentries of the entry.
    check_id( subent )
    nbr = subent[5:]
    try:
        tables = entrydata['data_tables']
        table = tables.get( nbr ) or {}
        if not table.get('data'):
            raise DataError( f'No data table in EXFOR subentry {subent}' )
        bib = entrydata['bib_record']
        return {
            'subentry' : subent,
            'entry_last_updated' : entrydata['last_updated'],
            'entry_number_of_revisions' : entrydata['number_of_revisions'],
            'bib_record' : { k : bib[k]
                             for k in ( 'title', 'authors', 'references' ) },
            'reactions' : entrydata['reactions'][nbr],
            'entry_common' : tables['001'].get('common'),
            'common' : table.get('common'),
            'data' : table['data'],
        }
    except ( KeyError, TypeError, AttributeError ) as e:
        raise DataError( f'EXFOR subentry {subent}: malformed upstream data'
                         f' ({type(e).__name__}: {e})' ) from e

def cache_path( subent ):
    check_id( subent )
    return exfor_dir / f'{subent}.json'

def cached_ids():
    return sorted( f.stem for f in exfor_dir.glob('*.json')
                   if f.name != 'provenance.json' )

def load( subent ):
    # The cached data of a subentry.
    path = cache_path( subent )
    if not path.is_file():
        raise DataError( f'EXFOR subentry {subent} is not in the cache'
                         ' (run "ncdatalibtool fetch")' )
    try:
        return strict_loads( path.read_text() )
    except ValueError as e:
        raise DataError( f'{path.name}: {e}' ) from e

def _extract_many( subents ):
    # Downloads and extracts subentries, giving a dictionary subent -> record,
    # with a DataError in place of the record where that failed. Each entry
    # is only downloaded once.
    entries, out = {}, {}
    for subent in sorted( subents ):
        check_id( subent )
        entry = subent[:5]
        if entry not in entries:
            try:
                entries[entry] = download_entry( entry )
            except DataError as e:
                entries[entry] = e
        out[subent] = entries[entry]
        if not isinstance( out[subent], DataError ):
            try:
                out[subent] = extract( entries[entry], subent )
            except DataError as e:
                out[subent] = e
    return out

def fetch( subents ):
    # Downloads the given subentries and writes them to the cache, only if
    # all of them could be downloaded.
    records = _extract_many( subents )
    failed = { str( r ) : None for r in records.values()
               if isinstance( r, DataError ) }
    if failed:
        raise DataError( '\n'.join( failed ) )
    exfor_dir.mkdir( parents = True, exist_ok = True )
    for subent, record in records.items():
        write_json( cache_path( subent ), record )
        print( f'Wrote {cache_path(subent).name}' )

def check_upstream( subents ):
    # Compares cached subentries with upstream. Returns a list of messages
    # describing the differences and failures (empty if all is in sync).
    problems = []
    for subent, record in _extract_many( subents ).items():
        try:
            if isinstance( record, DataError ):
                raise record
            cached = load( subent )
        except DataError as e:
            if str( e ) not in problems:
                problems.append( str( e ) )
            continue
        if cached == record:
            continue
        msg = f'EXFOR subentry {subent} differs from upstream'
        key = 'entry_last_updated'
        if cached[key] != record[key]:
            msg += ( f' (entry updated {record[key]},'
                     f' cache is from {cached[key]})' )
        problems.append( msg )
    return problems

def series( record ):
    # The measurements of a cached subentry (a list of normalise.Series).
    return normalise.exfor_series( record )

def calculated( record ):
    # The EXFOR code of values which are not measured (e.g. "CALC"), or None.
    return normalise.exfor_calculated( record )

def quantity( _record ):
    # (only total cross sections are taken from EXFOR)
    return 'total_xs'

def _publication( ref, names ):
    # A reference of an EXFOR entry: its code written out with the names of
    # the EXFOR dictionary, with the DOI, which is a field or a line
    # "#doi:..." of the free text, and the other lines of the free text as a
    # note.
    lines = [ t.strip() for t in ref.get('free_txt') or [] ]
    dois = [ t[5:].strip() for t in lines if t.lower().startswith('#doi:') ]
    return {
        'text' : exfordict.text( ref['x4_code'], names ),
        'doi' : ref.get('doi') or ( dois[0] if dois else None ),
        'note' : ' '.join( t for t in lines
                           if t and not t.lower().startswith('#doi:') ),
    }

def describe( record ):
    # Where the data of a cached subentry comes from, for the website.
    bib = record['bib_record']
    pubs = bib['references']
    names = exfordict.load()
    prov = provenance.load( 'exfor' )
    return {
        'library' : name,
        'id' : record['subentry'],
        'title' : bib['title'].strip(),
        'authors' : [ a['name'] for a in bib['authors'] ],
        'year' : pubs[0].get('publication_year') if pubs else None,
        'publications' : [ _publication( r, names ) for r in pubs ],
        'updated' : record['entry_last_updated'],
        'url' : browse_url( record['subentry'] ),
        'origin' : '',
        'terms' : terms.describe( prov['terms'],
                                  stated_at = prov['licence_stated_at'] ),
    }
