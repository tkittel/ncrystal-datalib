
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

"""Layout of the JSON files in 3rdparty/."""

import json
import os
import pathlib
import tempfile

def format_json( obj, indent = '' ):
    """JSON text with one line per dictionary key, and lists of numbers or
    texts on a single line (so each column of a table is one line)."""
    if isinstance( obj, dict ) and obj:
        sub = indent + ' '
        items = ( f'{sub}{json.dumps(k)}: {format_json(v,sub)}'
                  for k, v in obj.items() )
        return '{\n' + ',\n'.join( items ) + '\n' + indent + '}'
    if ( isinstance( obj, list ) and obj
         and any( isinstance( e, ( dict, list ) ) for e in obj ) ):
        sub = indent + ' '
        items = ( sub + format_json( e, sub ) for e in obj )
        return '[\n' + ',\n'.join( items ) + '\n' + indent + ']'
    return json.dumps( obj, ensure_ascii = False )

def write_json( path, obj ):
    """Writes obj in that layout, atomically: an interrupted write leaves the
    file as it was."""
    fd, tmp = tempfile.mkstemp( dir = path.parent, suffix = '.tmp' )
    tmp = pathlib.Path( tmp )
    try:
        with os.fdopen( fd, 'w', encoding = 'utf-8' ) as fh:
            fh.write( format_json( obj ) + '\n' )
        tmp.chmod( 0o644 )
        tmp.replace( path )
    except BaseException:
        tmp.unlink()
        raise

def _no_constant( name ):
    raise ValueError( f'{name} is not a number of JSON' )

def no_repeats( pairs ):
    """An object_pairs_hook of json.loads, for files edited by hand: repeated
    keys (of which Python keeps the last) are errors."""
    table = dict( pairs )
    if len( table ) != len( pairs ):
        keys = [ k for k, _ in pairs ]
        repeated = sorted( k for k in table if keys.count( k ) > 1 )
        raise ValueError( f'repeated keys: {repeated}' )
    return table

def strict_loads( text ):
    """As json.loads, but NaN and Infinity (which Python allows) are errors."""
    return json.loads( text, parse_constant = _no_constant )
