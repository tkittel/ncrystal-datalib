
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

"""Error type for problems with data or definitions."""

import contextlib

class DataError( Exception ):
    pass

class DownloadError( DataError ):
    """A failure of the network or a server, not of the data."""

@contextlib.contextmanager
def within( where ):
    """Prefixes the messages of problems found inside with where they are."""
    try:
        yield
    except DataError as e:
        raise DataError( f'{where}: {e}' ) from e

def no_more( table, what ):
    """Fails if keys are left in a table of which the known ones were taken."""
    if table:
        raise DataError( f'unknown keys in {what}: {sorted(table)}' )
