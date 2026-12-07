////////////////////////////////////////////////////////////////////////////////
//                                                                            //
//  This file is part of NCrystal (see https://mctools.github.io/ncrystal/)   //
//                                                                            //
//  Copyright 2015-2026 NCrystal developers                                   //
//                                                                            //
//  Licensed under the Apache License, Version 2.0 (the "License");           //
//  you may not use this file except in compliance with the License.          //
//  You may obtain a copy of the License at                                   //
//                                                                            //
//      http://www.apache.org/licenses/LICENSE-2.0                            //
//                                                                            //
//  Unless required by applicable law or agreed to in writing, software       //
//  distributed under the License is distributed on an "AS IS" BASIS,         //
//  WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.  //
//  See the License for the specific language governing permissions and       //
//  limitations under the License.                                            //
//                                                                            //
////////////////////////////////////////////////////////////////////////////////

// Small C layer between NCrystal and the JavaScript code of the website.
// It only uses pointers and numbers in its interface (the NCrystal C API
// passes its handles as structs by value), and turns NCrystal errors into
// return values.
//
// Functions returning char* give a string which must be released with
// ncweb_free, or NULL in case of errors. Functions returning int give 1, or 0
// in case of errors. After an error, ncweb_error gives the message.

#include "NCrystal/ncrystal.h"
#include <emscripten.h>
#include <stdlib.h>
#include <string.h>

static char* s_errmsg = NULL;

static int ncweb_check( void )
{
  // Returns 1 if the last NCrystal call succeeded. Otherwise keeps the error
  // message for ncweb_error, clears the NCrystal error and returns 0.
  if ( !ncrystal_error() )
    return 1;
  const char* msg = ncrystal_lasterror();
  free( s_errmsg );
  s_errmsg = (char*)malloc( strlen(msg) + 1 );
  if ( s_errmsg )
    strcpy( s_errmsg, msg );
  ncrystal_clearerror();
  return 0;
}

EMSCRIPTEN_KEEPALIVE void ncweb_init( void )
{
  // Must be called once, before anything else.
  ncrystal_setquietonerror( 1 );
  ncrystal_sethaltonerror( 0 );
}

EMSCRIPTEN_KEEPALIVE const char* ncweb_error( void )
{
  // Message of the most recent error (do not release it).
  return s_errmsg ? s_errmsg : "";
}

EMSCRIPTEN_KEEPALIVE void ncweb_free( char* str )
{
  ncrystal_dealloc_string( str );
}

EMSCRIPTEN_KEEPALIVE const char* ncweb_version( void )
{
  // NCrystal version (do not release it).
  return ncrystal_version_str();
}

EMSCRIPTEN_KEEPALIVE char* ncweb_query( const char* query )
{
  // NCrystal JSON query. Query items are separated by the character 0x07,
  // and the result is a JSON string.
  char* res = ncrystal_jsonquery( query );
  return ncweb_check() ? res : NULL;
}

EMSCRIPTEN_KEEPALIVE char* ncweb_dump( const char* cfgstr )
{
  // Text describing the material, like the output of "nctool --dump".
  ncrystal_info_t info = ncrystal_create_info( cfgstr );
  if ( !ncweb_check() )
    return NULL;
  char* res = ncrystal_dump_tostr( info, 0 );
  int ok = ncweb_check();
  ncrystal_unref( &info );
  return ok ? res : NULL;
}

EMSCRIPTEN_KEEPALIVE int ncweb_xsect( const char* cfgstr, size_t n,
                                      const double* ekin,
                                      double* scat, double* absn )
{
  // Scattering and absorption cross sections (barn per atom) of a
  // non-oriented material, at the n neutron energies in ekin (eV). The
  // results are written to the arrays scat and absn, both of length n.
  ncrystal_scatter_t sc = ncrystal_create_scatter( cfgstr );
  if ( !ncweb_check() )
    return 0;
  ncrystal_absorption_t ab = ncrystal_create_absorption( cfgstr );
  if ( !ncweb_check() ) {
    ncrystal_unref( &sc );
    return 0;
  }
  ncrystal_crosssection_nonoriented_many_sz( ncrystal_cast_scat2proc(sc),
                                             ekin, n, 1, scat );
  int ok = ncweb_check();
  if ( ok ) {
    ncrystal_crosssection_nonoriented_many_sz( ncrystal_cast_abs2proc(ab),
                                               ekin, n, 1, absn );
    ok = ncweb_check();
  }
  ncrystal_unref( &ab );
  ncrystal_unref( &sc );
  return ok;
}
