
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

"""Writes the validation data in the form used by the website.

The result is a JSON file per material with its plots, including the
measured data converted to energies in eV and cross sections in barn per
atom, and index.json with the list of materials.
"""

import json
import shutil

from . import exfor, normalise
from .paths import sitedata_dir

def _rounded( values ):
    # Limited to 9 significant digits, for smaller files.
    return [ float( f'{v:.9g}' ) for v in values ]

def _dataset( ref ):
    record = exfor.load( ref.exfor )
    bib = record['bib_record']
    authors = [ a['name'] for a in bib['authors'] ]
    pub = bib['references'][0] if bib['references'] else {}
    year = pub.get('publication_year')
    label = authors[0] if authors else f'EXFOR {ref.exfor}'
    if len( authors ) > 1:
        label += ' et al.'
    if year:
        label += f' ({year})'
    series = []
    for s in sorted( normalise.exfor_series( record ),
                     key = lambda s : s.temperature or 0.0 ):
        scale = 1.0 / ref.divide_by
        series.append( {
            'temperature' : s.temperature,
            'ekin' : _rounded( s.ekin ),
            'xs' : _rounded( x * scale for x in s.xs ),
            'xs_err' : s.xs_err and _rounded( x * scale for x in s.xs_err ),
        } )
    return {
        'label' : label,
        'note' : ref.note,
        'divide_by' : ref.divide_by,
        'source' : {
            'library' : 'EXFOR',
            'id' : ref.exfor,
            'title' : bib['title'],
            'authors' : authors,
            'year' : year,
            'reference' : ( pub.get('x4_code') or '' ).strip('()'),
            'doi' : pub.get('doi'),
            'updated' : record['entry_last_updated'],
            'url' : exfor.browse_url( ref.exfor ),
        },
        'series' : series,
    }

def _plot( matdef, plot ):
    return {
        'kind' : plot.kind,
        'cfgs' : [ matdef.cfgstr( c ) for c in plot.cfg ],
        'comment' : plot.comment,
        'xrange' : plot.xrange,
        'yrange' : plot.yrange,
        'datasets' : [ _dataset( d ) for d in plot.data ],
    }

def write( matdefs, outdir = sitedata_dir ):
    """Writes the files for the given materials to the output directory,
    replacing its contents."""
    if outdir.exists():
        shutil.rmtree( outdir )
    outdir.mkdir( parents = True )
    for m in matdefs:
        data = { 'material' : m.material,
                 'plots' : [ _plot( m, p ) for p in m.plots ] }
        outdir.joinpath( f'{m.material}.json' ).write_text( json.dumps(data) )
    index = { 'materials' : [ m.material for m in matdefs ] }
    outdir.joinpath('index.json').write_text( json.dumps(index) )
