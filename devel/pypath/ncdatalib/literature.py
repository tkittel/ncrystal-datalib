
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
   "quantity": "total_xs",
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
- "quantity" (optional, "total_xs" if left out) is what was measured, which
  decides the names and units of the values of the series (see quantities
  below), e.g. for "heat_capacity":
    {"temperatures_K": [10, 20], "cp_J_per_K_mol": [0.01, 0.1],
     "cp_err_J_per_K_mol": [0.001, 0.01]}
- "series" has one item per sample temperature (or, for quantities measured
  against the temperature, usually just one). "temperature_K" and the
  uncertainties can be left out if not known.
- Values are kept as published, e.g. per molecule. Conversion to values per
  atom is done where the data is used ("divide_by" in validation/).
- "calculated" (optional, false if left out): true for values which are not
  measured (e.g. from DFT or other codes), shown as such.

Instead of "quantity" and "series", a file can hold an NCrystal data file
(.ncmat) from elsewhere, for "[[datafile]]" in validation/, as its lines:

  "datafile": {"lines": ["NCMAT v7", "..."]}
"""

import dataclasses
import json
import math
import re

from . import provenance, terms
from .errors import DataError, no_more
from .normalise import Series
from .paths import literature_dir

name = 'literature'

# What can be measured: the names of the values in a series (points,
# values, uncertainties), all in fixed units, and whether the points are
# temperatures (else a series can have the temperature of its sample).
@dataclasses.dataclass( frozen = True )
class Quantity:
    x : str
    y : str
    y_err : str
    against_temperature : bool = False

quantities = {
    # Total cross section (barn) against neutron energy (eV):
    'total_xs' : Quantity( 'energy_eV', 'xs_barn', 'xs_err_barn' ),
    # Heat capacity at constant pressure (J/(K mol)):
    'heat_capacity' : Quantity( 'temperatures_K', 'cp_J_per_K_mol',
                                'cp_err_J_per_K_mol', True ),
    # Mean squared displacement along a direction (square angstrom):
    'msd' : Quantity( 'temperatures_K', 'msd_AA2', 'msd_err_AA2', True ),
    # Debye-Waller factor B = 8 pi^2 msd (square angstrom):
    'debye_waller_b' : Quantity( 'temperatures_K', 'b_AA2', 'b_err_AA2',
                                 True ),
    # Phonon density of states (arbitrary units) against energy (meV):
    'dos' : Quantity( 'energy_meV', 'dos', 'dos_err' ),
}

def quantity( record ):
    """What a data set holds (a key of quantities, or None for a data
    file)."""
    if 'datafile' in record:
        return None
    return record.get( 'quantity', 'total_xs' )

def calculated( record ):
    # Text noting values which are not measured, or None.
    return 'calculated' if record.get( 'calculated' ) else None

def datafile( record ):
    # The text of the data file of a data set.
    return ''.join( f'{line}\n' for line in record['datafile']['lines'] )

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
        calc = rest.pop( 'calculated', False )
        if not isinstance( calc, bool ):
            raise DataError( 'invalid "calculated"' )
        if 'datafile' in rest:
            _datafile( rest.pop( 'datafile' ), calc )
            no_more( rest, 'file' )
            return data
        q = quantities.get( rest.pop( 'quantity', 'total_xs' ) )
        if not q:
            raise DataError( 'invalid "quantity" (one of: '
                             + ', '.join( quantities ) + ')' )
        series = rest.pop( 'series', None )
        if not isinstance( series, list ) or not series:
            raise DataError( 'missing or invalid "series"' )
        for s in map( dict, series ):
            if not q.against_temperature:
                t = s.pop( 'temperature_K', None )
                if not ( t is None or _is_number( t, positive = True ) ):
                    raise DataError( 'invalid "temperature_K"' )
            n = len( _numbers( s, q.x, positive = True ) )
            _numbers( s, q.y, n )
            _numbers( s, q.y_err, n, optional = True )
            no_more( s, 'series' )
        no_more( rest, 'file' )
    except ( DataError, ValueError, TypeError, AttributeError ) as e:
        raise DataError( f'{path.name}: {e}' ) from e
    return data

def _datafile( d, calc ):
    if calc:
        raise DataError( '"calculated" with "datafile"' )
    d = dict( d )
    lines = d.pop( 'lines', None )
    if not ( isinstance( lines, list ) and lines
             and all( isinstance( x, str ) and '\n' not in x
                      for x in lines ) ):
        raise DataError( 'missing or invalid "lines"' )
    no_more( d, 'datafile' )

def series( record ):
    # The values of a data set (a list of normalise.Series), in the units of
    # its quantity (none for a data file).
    if 'datafile' in record:
        return []
    q = quantities[quantity( record )]
    return [ Series( temperature = s.get('temperature_K'), x = s[q.x],
                     y = s[q.y], y_err = s.get( q.y_err ) )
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
