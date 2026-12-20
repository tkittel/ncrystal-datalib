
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
atom, with where each data set comes from and the terms under which it is
shown (see terms.py), and index.json with the list of materials.
"""

import json
import shutil

from .defs import sources
from .paths import buildinfo_file, sitedata_dir

def _rounded( values ):
    # Limited to 9 significant digits, for smaller files.
    return [ float( f'{v:.9g}' ) for v in values ]

def _dataset( ref ):
    source = sources[ref.source]
    record = source.load( ref.id )
    info = source.describe( record )
    authors, year = info['authors'], info['year']
    label = authors[0] if authors else f'{source.name} {ref.id}'
    if len( authors ) > 1:
        label += ' et al.'
    if year:
        label += f' ({year})'
    series = []
    for s in sorted( source.series( record ),
                     key = lambda s : s.temperature or 0.0 ):
        scale = 1.0 / ref.divide_by
        series.append( {
            'temperature' : s.temperature,
            'extra' : ref.extra or ref.is_extra_temperature( s.temperature ),
            'ekin' : _rounded( s.ekin ),
            'xs' : _rounded( x * scale for x in s.xs ),
            'xs_err' : s.xs_err and _rounded( x * scale for x in s.xs_err ),
        } )
    return {
        'label' : label,
        'note' : ref.note,
        'divide_by' : ref.divide_by,
        'extra' : ref.extra,
        'source' : info,
        'series' : series,
    }

def _plot( matdef, plot ):
    return {
        'kind' : plot.kind,
        'extra' : plot.extra,
        'cfgs' : [ matdef.cfgstr( c ) for c in plot.cfg ],
        'extra_cfgs' : [ matdef.cfgstr( c ) for c in plot.extra_cfg ],
        'comment' : plot.comment,
        'xmin' : plot.xmin,
        'xmax' : plot.xmax,
        'ymin' : plot.ymin,
        'ymax' : plot.ymax,
        'datasets' : [ _dataset( d ) for d in plot.data ],
    }

def of_build( matdefs, buildinfo = buildinfo_file ):
    """The materials whose data files are in the WebAssembly module: all,
    unless it was built with only some (wasm/build.py --only)."""
    only = None
    if buildinfo.is_file():
        only = json.loads( buildinfo.read_text() ).get( 'stdlib_only' )
    if only is None:
        return matdefs
    return [ m for m in matdefs if m.material in only ]

def write( matdefs, outdir = sitedata_dir ):
    """Writes the files for the given materials to the output directory, and
    removes other files there. Files are only written if their contents
    change, so that their times of modification tell the build what
    changed."""
    files = { f'{m.material}.json' : {
        'material' : m.material,
        'plots' : [ _plot( m, p ) for p in m.plots ] } for m in matdefs }
    files['index.json'] = { 'materials' : [ m.material for m in matdefs ] }
    outdir.mkdir( parents = True, exist_ok = True )
    for path in outdir.iterdir():
        if path.name not in files:
            if path.is_dir():
                shutil.rmtree( path )
            else:
                path.unlink()
    for name, data in files.items():
        path = outdir / name
        text = json.dumps( data, allow_nan = False )
        if not path.is_file() or path.read_text() != text:
            path.write_text( text )
