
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

"""The terms under which data from others is kept in 3rdparty/ and shown.

Only those listed here are accepted. Adding one is a deliberate decision: a
licence qualifies only if it allows keeping copies in this public repository,
reformatting and converting them, and showing them on the website to anyone.
"""

import dataclasses

from .errors import DataError

@dataclasses.dataclass(frozen = True)
class Terms:
    label : str
    # The text of the licence (None if the terms are not a licence):
    url : str | None = None

TERMS = {
    'CC0-1.0' : Terms( 'CC0 1.0',
                       'https://creativecommons.org/publicdomain/zero/1.0/' ),
    'CC-BY-4.0' : Terms( 'CC BY 4.0',
                         'https://creativecommons.org/licenses/by/4.0/' ),
    'CC-BY-SA-4.0' : Terms( 'CC BY-SA 4.0',
                            'https://creativecommons.org/licenses/by-sa/4.0/' ),
    'MIT' : Terms( 'MIT', 'https://opensource.org/license/mit' ),
    'Apache-2.0' : Terms( 'Apache 2.0',
                          'https://www.apache.org/licenses/LICENSE-2.0' ),
    # Numerical values from a publication, which is cited:
    'publication-values' : Terms( 'Numerical values from the publication' ),
    # Values given by one of their authors, for use here:
    'personal-communication' : Terms( 'Personal communication' ),
}

def check( terms ):
    if terms not in TERMS:
        raise DataError( f'unknown terms "{terms}" (known: '
                         + ', '.join( TERMS ) + ')' )
    return TERMS[terms]

def is_licence( terms ):
    return check( terms ).url is not None

def describe( terms, *, stated_at = None, by = None, year = None ):
    # The terms of a data set, for the website: the licence and where it is
    # stated, or who gave the values and when.
    t = check( terms )
    return { 'id' : terms, 'label' : t.label, 'url' : t.url,
             'stated_at' : stated_at, 'by' : by, 'year' : year }
