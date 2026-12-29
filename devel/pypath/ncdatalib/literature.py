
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

- "reference" needs "doi" (not as a URL) or "url". It can only be left out
  with the terms "personal-communication".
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
- Uncertainties can not be negative. The energies of "dos" and "gdos" must
  increase strictly, as must the points of data drawn as a line (see "line" in
  validation/README.md).
- Values are kept as published, e.g. per molecule. Conversion to values per
  atom is done where the data is used ("divide_by" in validation/).
- "dispersion": a series per direction of the wave vector and branch (or
  all branches as points), with the direction, e.g.:
    {"direction": "Gamma-Z", "xi": [0, 0.1], "energy_meV": [0, 5.2],
     "energy_err_meV": [0, 0.2]}
  "xi" is the reduced wave vector along the direction (from 0). Energies can
  be given as frequencies ("frequency_THz", "frequency_err_THz") or
  wavenumbers ("wavenumber_invcm", "wavenumber_err_invcm") instead. A series
  of one branch can have its label, as published (or matched to the
  published ones, for calculated values), e.g. "branch": "A1 2". Energies of
  modes at the centre of the Brillouin zone have the direction "Gamma" (and
  "xi" all 0), and can say how they were measured ("method": "Raman", "IR"
  or "neutron").
- "sound_velocity": a series per direction of the wave vector and acoustic
  branch, with one value, e.g.:
    {"direction": "Gamma-Z", "branch": "LA", "velocity_m_per_s": 6800,
     "velocity_err_m_per_s": 50, "method": "elastic constants"}
  ("method" optional: "elastic constants" or "ultrasound").
- "uij": anisotropic displacements against the temperature, a series per
  site and component, e.g.:
    {"site": "F", "component": "U11", "temperatures_K": [10, 300],
     "uij_AA2": [0.004, 0.009], "uij_err_AA2": [0.0002, 0.0003]}
  "component" is one of U11, U22, U33, U12, U13 and U23, as in CIF files
  (relative to the normalised reciprocal axes). "site" is the element (or
  label of the atoms), with the fractional coordinates of a position of the
  site ("position": [x, y, z]) if it has several sites.
- "gdos": neutron-weighted (generalised) phonon density of states, of all
  atoms of the material together, with what is needed to calculate the same:
    {"xs": "total", "fwhm_meV": [1.5, 0.02], "q_invAA": [4, 0.05],
     "energy_meV": [5, 10], "gdos": [0.1, 0.3], "gdos_err": [0.01, 0.02]}
  "xs" is the kind of scattering cross section by which the atoms are
  weighted ("total" or "incoherent"). "fwhm_meV" is the energy resolution
  [a, b], with FWHM = a + b E at energy E (meV), and "q_invAA" the momentum
  transfer [a, b], with Q = a + b E, for the Debye-Waller factor (both 0 if
  already corrected for). "origin" must say where these come from.
- "calculated" (optional, false if left out): true for values which are not
  measured (e.g. from DFT or other codes), shown as such.

Instead of "quantity" and "series", a file can hold an NCrystal data file
(.ncmat) from elsewhere, for "[[datafile]]" in validation/, as its lines:

  "datafile": {"lines": ["NCMAT v7", "..."]}
"""

import dataclasses
import itertools
import json
import math
import re

from . import provenance, terms
from .errors import DataError, no_more, within
from .jsonfmt import no_repeats
from .normalise import Series
from .paths import literature_dir

name = 'literature'

# Planck constant over elementary charge: meV per THz.
_meV_per_THz = 6.62607015e-34 / 1.602176634e-19 * 1e15
# meV per inverse centimetre (Planck constant times speed of light):
_meV_per_invcm = _meV_per_THz * 299792458e2 * 1e-12

# How measured energies at the zone centre, and sound velocities, can have
# been obtained ("method"):
methods = { 'dispersion' : ( 'Raman', 'IR', 'neutron' ),
            'sound_velocity' : ( 'elastic constants', 'ultrasound' ) }

# The kinds of cross sections which weight the atoms of a "gdos" ("xs"):
gdos_xs = ( 'total', 'incoherent' )

uij_components = ( 'U11', 'U22', 'U33', 'U12', 'U13', 'U23' )

# What can be measured: the names of the values in a series (points,
# values, uncertainties), all in fixed units, whether the points are
# temperatures (else a series can have the temperature of its sample),
# whether points can be 0 (else they must be positive), whether series have
# a direction, and other names of the values and uncertainties, with the
# factor to the units of those of y. Without x, a series has one value
# (not a list).
@dataclasses.dataclass( frozen = True )
class Quantity:
    x : str
    y : str
    y_err : str
    against_temperature : bool = False
    x_from_zero : bool = False
    directions : bool = False
    y_other : tuple = ()

quantities = {
    # Total cross section (barn) against neutron energy (eV):
    'total_xs' : Quantity( 'energy_eV', 'xs_barn', 'xs_err_barn' ),
    # Heat capacity at constant pressure (J/(K mol)):
    'heat_capacity' : Quantity( 'temperatures_K', 'cp_J_per_K_mol',
                                'cp_err_J_per_K_mol', True ),
    # Entropy (J/(K mol)):
    'entropy' : Quantity( 'temperatures_K', 's_J_per_K_mol',
                          's_err_J_per_K_mol', True ),
    # Mean squared displacement along a direction (square angstrom):
    'msd' : Quantity( 'temperatures_K', 'msd_AA2', 'msd_err_AA2', True ),
    # Debye-Waller factor B = 8 pi^2 msd (square angstrom):
    'debye_waller_b' : Quantity( 'temperatures_K', 'b_AA2', 'b_err_AA2',
                                 True ),
    # Phonon density of states (arbitrary units) against energy (meV):
    'dos' : Quantity( 'energy_meV', 'dos', 'dos_err' ),
    # Neutron-weighted density of states, likewise:
    'gdos' : Quantity( 'energy_meV', 'gdos', 'gdos_err' ),
    # Phonon dispersion: phonon energies (meV) against the reduced wave
    # vector along a direction:
    'dispersion' : Quantity( 'xi', 'energy_meV', 'energy_err_meV',
                             x_from_zero = True, directions = True,
                             y_other = ( ( 'frequency_THz',
                                           'frequency_err_THz',
                                           _meV_per_THz ),
                                         ( 'wavenumber_invcm',
                                           'wavenumber_err_invcm',
                                           _meV_per_invcm ) ) ),
    # Sound velocity (m/s) of an acoustic branch along a direction:
    'sound_velocity' : Quantity( '', 'velocity_m_per_s',
                                 'velocity_err_m_per_s', directions = True ),
    # Anisotropic displacement (square angstrom) of a site, by component:
    'uij' : Quantity( 'temperatures_K', 'uij_AA2', 'uij_err_AA2', True ),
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

def target( _record ):
    # (isotopes are only told apart in EXFOR)
    return None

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

def strictly_increasing( values ):
    return all( a < b for a, b in itertools.pairwise( values ) )

def _is_number( v, *, positive = False, from_zero = False ):
    # (bool is a subclass of int, but not a number here)
    return ( isinstance( v, ( int, float ) ) and not isinstance( v, bool )
             and math.isfinite( v ) and ( v > 0 or not positive )
             and ( v >= 0 or not from_zero ) )

def _numbers( table, key, n = None, *, optional = False, positive = False,
              from_zero = False ):
    value = table.pop( key, None )
    if value is None and optional:
        return None
    if not ( isinstance( value, list ) and value
             and all( _is_number( v, positive = positive,
                                  from_zero = from_zero ) for v in value )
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
    doi = provenance.text( ref, 'doi', optional = True )
    if doi and not re.fullmatch( r'10\.\S+/\S+', doi ):
        raise DataError( f'invalid "doi": "{doi}" (as "10.1234/5678", not as'
                         ' a URL)' )
    if not any( [ doi, provenance.text( ref, 'url', optional = True ) ] ):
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
        data = json.loads( path.read_text( encoding = 'utf-8' ),
                           object_pairs_hook = no_repeats )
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
        name = rest.pop( 'quantity', 'total_xs' )
        q = quantities.get( name )
        if not q:
            raise DataError( 'invalid "quantity" (one of: '
                             + ', '.join( quantities ) + ')' )
        series = rest.pop( 'series', None )
        if not isinstance( series, list ) or not series:
            raise DataError( 'missing or invalid "series"' )
        for i, s in enumerate( series, 1 ):
            with within( f'series {i}' ):
                _check_series( name, s )
        no_more( rest, 'file' )
    except ( DataError, ValueError, TypeError, AttributeError ) as e:
        raise DataError( f'{path.name}: {e}' ) from e
    return data

def _check_series( name, s ):
    if not isinstance( s, dict ):
        raise DataError( 'not a table' )
    s, q = dict( s ), quantities[name]
    if not q.against_temperature:
        t = s.pop( 'temperature_K', None )
        if not ( t is None or _is_number( t, positive = True ) ):
            raise DataError( 'invalid "temperature_K"' )
    direction = _series_fields( name, s )
    y, y_err, _ = _y_names( q, s )
    if not q.x:
        _number( s, y, positive = True )
        _number( s, y_err, optional = True, from_zero = True )
        no_more( s, 'series' )
        return
    xs = _numbers( s, q.x, positive = not q.x_from_zero,
                   from_zero = q.x_from_zero )
    if direction == 'Gamma' and any( xs ):
        raise DataError( '"xi" must be 0 along "Gamma"' )
    if name in ( 'dos', 'gdos' ) and not strictly_increasing( xs ):
        raise DataError( f'"{q.x}" must be strictly increasing' )
    _numbers( s, y, len( xs ) )
    _numbers( s, y_err, len( xs ), optional = True, from_zero = True )
    no_more( s, 'series' )

def _number( table, key, *, optional = False, positive = False,
             from_zero = False ):
    value = table.pop( key, None )
    if value is None and optional:
        return None
    if not _is_number( value, positive = positive, from_zero = from_zero ):
        raise DataError( f'missing or invalid "{key}"' )
    return float( value )

def _series_fields( name, s ):
    # Takes the fields of a series of a quantity other than its values, and
    # gives its direction (None if none).
    q = quantities[name]
    direction = None
    if q.directions:
        direction = provenance.text( s, 'direction' )
        provenance.text( s, 'branch', optional = name != 'sound_velocity' )
    if 'method' in s:
        method = provenance.text( s, 'method' )
        if method not in methods.get( name, () ):
            raise DataError( f'invalid "method": "{method}"' )
        if name == 'dispersion' and direction != 'Gamma':
            raise DataError( '"method" is only for energies along "Gamma"' )
    if name == 'gdos':
        if s.pop( 'xs', None ) not in gdos_xs:
            raise DataError( 'missing or invalid "xs" (one of: '
                             + ', '.join( gdos_xs ) + ')' )
        for key in ( 'fwhm_meV', 'q_invAA' ):
            _numbers( s, key, 2 )
    if name == 'uij':
        provenance.text( s, 'site' )
        if s.pop( 'component', None ) not in uij_components:
            raise DataError( 'missing or invalid "component" (one of: '
                             + ', '.join( uij_components ) + ')' )
        pos = s.pop( 'position', None )
        if pos is not None and not (
                isinstance( pos, list ) and len( pos ) == 3
                and all( _is_number( v ) and 0 <= v < 1 for v in pos ) ):
            raise DataError( 'invalid "position" (three fractional'
                             ' coordinates in [0,1))' )
    return direction

def _y_names( q, s ):
    # The names of the values and uncertainties used in a series, and the
    # factor to the units of the quantity.
    used = [ o for o in q.y_other if o[0] in s ]
    for o in q.y_other:
        if o[1] in s and o not in used:
            raise DataError( f'"{o[1]}" without "{o[0]}"' )
    if len( used ) + ( q.y in s or q.y_err in s ) > 1:
        raise DataError( 'values given in more than one unit' )
    return used[0] if used else ( q.y, q.y_err, 1.0 )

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
    def one( s ):
        y, y_err, f = _y_names( q, s )
        values, err = s[y], s.get( y_err )
        if not q.x:
            values, err = [ values ], None if err is None else [ err ]
        return Series( temperature = s.get('temperature_K'),
                       x = s[q.x] if q.x else [],
                       y = [ v * f for v in values ],
                       y_err = err and [ v * f for v in err ],
                       direction = s.get('direction'),
                       branch = s.get('branch'),
                       method = s.get('method'),
                       site = s.get('site'),
                       position = s.get('position'),
                       component = s.get('component'),
                       gdos = ( { 'xs' : s['xs'], 'fwhm' : s['fwhm_meV'],
                                  'q' : s['q_invAA'] }
                                if 'xs' in s else None ) )
    return [ one( s ) for s in record['series'] ]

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
