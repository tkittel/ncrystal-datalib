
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

"""Downloads of JSON files."""

import http.client
import time
import urllib.error
import urllib.request

from .errors import DataError, DownloadError
from .jsonfmt import strict_loads

_attempts = 3
_pause_s = 5

def download_json( url ):
    """The contents of a JSON file, tried a few times. Raises DownloadError if
    all attempts fail, and another DataError if there is no such file."""
    for attempt in range( _attempts ):
        if attempt:
            time.sleep( _pause_s )
        try:
            with urllib.request.urlopen( url, timeout = 60 ) as fh:
                return strict_loads( fh.read() )
        except ( OSError, ValueError, http.client.HTTPException ) as e:
            if isinstance( e, urllib.error.HTTPError ) and e.code in ( 404,
                                                                       410 ):
                raise DataError( f'No longer available: {url}' ) from e
            error = e
    raise DownloadError( f'Could not download {url}: {error}' ) from error
