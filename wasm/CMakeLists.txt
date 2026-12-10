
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

# Builds the WebAssembly module used by the website: NCrystal (used through its
# JSON queries), and the code of NCrystal plugins with ncweb_plugins.cc to
# switch them on. Must be configured with
# Emscripten (emcmake), and needs an NCrystal installation built with
# Emscripten as well. Normally invoked by the build.py script next to this
# file.
#
# Plugins are given as NCWEB_PLUGINS: a list of "<name>=<directory>", where
# the directory is laid out like <ncrystalrepo>/examples/plugin. Each becomes
# a target ncwebplugin_<name>, so that one which does not compile can be found
# and left out. Only those named in NCWEB_PLUGINS_LINKED go into the module.

cmake_minimum_required(VERSION 3.25...3.31)
project(ncweb LANGUAGES C CXX)

if ( NOT EMSCRIPTEN )
  message( FATAL_ERROR "This project must be built with Emscripten." )
endif()

find_package(NCrystal REQUIRED)

#Stack size: well above the 64KB default, as headroom, since a stack overflow
#is not detected in WebAssembly.
set( ncweb_stack_size "1MB" )

set( NCWEB_PLUGINS "" CACHE STRING "Plugins, as a list of <name>=<directory>" )
set( NCWEB_PLUGINS_LINKED "" CACHE STRING "Names of plugins put in the module" )

add_executable( ncrystal "${PROJECT_SOURCE_DIR}/ncweb_plugins.cc" )
set_target_properties( ncrystal PROPERTIES LINKER_LANGUAGE CXX SUFFIX ".mjs" )
target_include_directories( ncrystal PRIVATE "${PROJECT_BINARY_DIR}/generated" )

#The code of plugins is compiled as static plugins (NCPLUGIN_STATIC, see
#NCPluginBoilerplate.hh of NCrystal): the only C function of each is then
#ncplugin_register_<name>, so that all plugins fit in one module.
set( ncweb_table_decl "" )
set( ncweb_table_rows "" )
foreach( entry ${NCWEB_PLUGINS} )
  if ( NOT "${entry}" MATCHES "^([A-Za-z0-9_]+)=(.+)$" )
    message( FATAL_ERROR "Invalid entry in NCWEB_PLUGINS: ${entry}" )
  endif()
  set( name "${CMAKE_MATCH_1}" )
  set( dir "${CMAKE_MATCH_2}" )
  file( GLOB srcs LIST_DIRECTORIES false "${dir}/src/*.cc" )
  set( lib "ncwebplugin_${name}" )
  add_library( ${lib} OBJECT EXCLUDE_FROM_ALL ${srcs} )
  target_compile_definitions(
    ${lib} PRIVATE
    "NCPLUGIN_NAME=${name}"
    "NCPLUGIN_STATIC"
    "NCRYSTAL_NO_CMATH_CONSTANTS"
  )
  target_compile_options( ${lib} PRIVATE -fwasm-exceptions )
  target_link_libraries( ${lib} PRIVATE NCrystal::NCrystal )
  target_include_directories( ${lib} PRIVATE "${dir}/src" )
  if ( "${name}" IN_LIST NCWEB_PLUGINS_LINKED )
    target_link_libraries( ncrystal PRIVATE ${lib} )
    string( APPEND ncweb_table_decl "  void ncplugin_register_${name}();\n" )
    string(
      APPEND ncweb_table_rows
      "  { \"${name}\", ncplugin_register_${name} },\n"
    )
  endif()
endforeach()
file(
  CONFIGURE OUTPUT "${PROJECT_BINARY_DIR}/generated/ncweb_plugins_table.hh"
  CONTENT "// Written by CMakeLists.txt: the plugins compiled into the module.
extern \"C\" {
${ncweb_table_decl}}
static const struct { const char* name; void (*regfct)(); }
ncweb_plugins_table[] = {
${ncweb_table_rows}  { nullptr, nullptr }
};
"
)
target_compile_options(
  ncrystal PRIVATE -Wall -Wextra -pedantic -Werror -fwasm-exceptions
)
target_link_libraries( ncrystal PRIVATE NCrystal::NCrystal )
target_link_options(
  ncrystal PRIVATE
  -fwasm-exceptions
  -sMODULARIZE
  -sEXPORT_ES6
  -sENVIRONMENT=web,worker,node
  -sALLOW_MEMORY_GROWTH
  -sSTACK_SIZE=${ncweb_stack_size}
  #The functions of the NCrystal C API for JSON queries, and those of
  #ncweb_plugins.cc:
  -sEXPORTED_FUNCTIONS=_malloc,_free,_ncrystal_jsonquery,_ncrystal_dealloc_string,_ncrystal_fill_jsonarray,_ncrystal_jsonquery_inputarray,_ncrystal_jsonquery_inputtext,_ncrystal_sethaltonerror,_ncrystal_setquietonerror,_ncrystal_error,_ncrystal_lasterror,_ncrystal_clearerror,_ncweb_error,_ncweb_has_plugin,_ncweb_plugin,_ncweb_plugin_test
  -sEXPORTED_RUNTIME_METHODS=UTF8ToString,stringToNewUTF8,stringToUTF8,lengthBytesUTF8,HEAPF64
)
