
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

# Builds the WebAssembly module used by the website: NCrystal plus the small C
# layer in ncweb.c. Must be configured with Emscripten (emcmake), and needs an
# NCrystal installation built with Emscripten as well. Normally invoked by
# the build.py script next to this file.

cmake_minimum_required(VERSION 3.25...3.31)
project(ncweb LANGUAGES C CXX)

if ( NOT EMSCRIPTEN )
  message( FATAL_ERROR "This project must be built with Emscripten." )
endif()

find_package(NCrystal REQUIRED)

#Stack size: the NCrystal MiniMC needs more than the 64KB default.
set( ncweb_stack_size "1MB" )

add_executable( ncrystal "${PROJECT_SOURCE_DIR}/ncweb.c" )
set_target_properties( ncrystal PROPERTIES LINKER_LANGUAGE CXX SUFFIX ".mjs" )
target_compile_options( ncrystal PRIVATE -Wall -Wextra -pedantic -Werror )
target_link_libraries( ncrystal PRIVATE NCrystal::NCrystal )
target_link_options(
  ncrystal PRIVATE
  -fwasm-exceptions
  -sMODULARIZE
  -sEXPORT_ES6
  -sENVIRONMENT=web,worker,node
  -sALLOW_MEMORY_GROWTH
  -sSTACK_SIZE=${ncweb_stack_size}
  -sEXPORTED_FUNCTIONS=_malloc,_free
  -sEXPORTED_RUNTIME_METHODS=UTF8ToString,stringToNewUTF8,HEAPF64
)
