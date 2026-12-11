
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

"""The bases on which data from others is kept in 3rdparty/ and shown.

Only those listed here are accepted. Adding one is a deliberate decision:
many licences do not allow what is done with the data here.
"""

import dataclasses

from .errors import DataError

@dataclasses.dataclass(frozen = True)
class Basis:
    label : str
    # The text of the licence (None if the basis is not a licence):
    url : str | None = None

bases = {
    'CC0-1.0' : Basis( 'CC0 1.0',
                       'https://creativecommons.org/publicdomain/zero/1.0/' ),
    'CC-BY-4.0' : Basis( 'CC BY 4.0',
                         'https://creativecommons.org/licenses/by/4.0/' ),
    'CC-BY-SA-4.0' : Basis( 'CC BY-SA 4.0',
                            'https://creativecommons.org/licenses/by-sa/4.0/' ),
    'MIT' : Basis( 'MIT', 'https://opensource.org/license/mit' ),
    'Apache-2.0' : Basis( 'Apache 2.0',
                          'https://www.apache.org/licenses/LICENSE-2.0' ),
    # Numerical values from a publication, which is cited:
    'publication-values' : Basis( 'Numerical values from the publication' ),
    # Values given by one of their authors, for use here:
    'personal-communication' : Basis( 'Personal communication' ),
}

def check( basis ):
    if basis not in bases:
        raise DataError( f'unknown basis "{basis}" (known: '
                         + ', '.join( bases ) + ')' )
    return bases[basis]

def is_licence( basis ):
    return check( basis ).url is not None

def describe( basis, *, stated_at = None, by = None, year = None ):
    # The basis of a data set, for the website: the licence and where it is
    # stated, or who gave the values and when.
    b = check( basis )
    return { 'id' : basis, 'label' : b.label, 'url' : b.url,
             'stated_at' : stated_at, 'by' : by, 'year' : year }
