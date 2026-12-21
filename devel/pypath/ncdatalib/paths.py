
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

"""Locations in the repository."""

import pathlib

reporoot = pathlib.Path(__file__).resolve().parents[3]
validation_dir = reporoot / 'validation'
datafiles_dir = validation_dir / 'datafiles'
thirdparty_dir = reporoot / '3rdparty'
exfor_dir = thirdparty_dir / 'exfor'
literature_dir = thirdparty_dir / 'literature'
exfordict_file = thirdparty_dir / 'exfordict' / 'codes.json'
radii_file = thirdparty_dir / 'wikidata' / 'covalent_radii.json'
sitedata_dir = reporoot / 'web' / 'public' / 'validation'
buildinfo_file = ( reporoot / 'web' / 'src' / 'engine' / 'generated'
                   / 'buildinfo.json' )
