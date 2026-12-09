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
// ncweb_free, or NULL in case of errors. Those returning const char* give a
// string which must not be released, and which is valid until the next call
// of the function. Functions returning int give 1, or 0 in case of errors.
// After an error, ncweb_error gives the message.

#include "NCrystal/ncrystal.h"
#include <emscripten.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

static char* s_errmsg = NULL;

void ncweb_seterror( const char* msg )
{
  // Keeps the message of an error for ncweb_error. (Not static, as it is
  // also used in ncweb_plugins.cc.)
  free( s_errmsg );
  s_errmsg = (char*)malloc( strlen(msg) + 1 );
  if ( s_errmsg )
    strcpy( s_errmsg, msg );
}

static int ncweb_check( void )
{
  // Returns 1 if the last NCrystal call succeeded. Otherwise keeps the error
  // message for ncweb_error, clears the NCrystal error and returns 0.
  if ( !ncrystal_error() )
    return 1;
  ncweb_seterror( ncrystal_lasterror() );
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

EMSCRIPTEN_KEEPALIVE char* ncweb_dump( const char* cfgstr, int verbosity )
{
  // Text describing the material, like the output of "nctool --dump". With
  // verbosity 0 long lists are shortened, with 1 less so, and with 2 they
  // are given in full.
  ncrystal_info_t info = ncrystal_create_info( cfgstr );
  if ( !ncweb_check() )
    return NULL;
  char* res = ncrystal_dump_tostr( info, verbosity );
  int ok = ncweb_check();
  ncrystal_unref( &info );
  return ok ? res : NULL;
}

EMSCRIPTEN_KEEPALIVE char* ncweb_process( const char* cfgstr, int absorption )
{
  // JSON description of the scattering (or absorption) process of a
  // material, with its components, as from ncrystal_dbg_process.
  char* res = NULL;
  if ( absorption ) {
    ncrystal_absorption_t ab = ncrystal_create_absorption( cfgstr );
    if ( !ncweb_check() )
      return NULL;
    res = ncrystal_dbg_process( ncrystal_cast_abs2proc( ab ) );
    ncrystal_unref( &ab );
  } else {
    ncrystal_scatter_t sc = ncrystal_create_scatter( cfgstr );
    if ( !ncweb_check() )
      return NULL;
    res = ncrystal_dbg_process( ncrystal_cast_scat2proc( sc ) );
    ncrystal_unref( &sc );
  }
  return ncweb_check() ? res : NULL;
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

EMSCRIPTEN_KEEPALIVE int ncweb_sample( const char* cfgstr, double ekin,
                                       size_t n, unsigned long seed,
                                       double* ekin_final, double* mu )
{
  // n scatterings of neutrons of energy ekin (eV) in a non-oriented
  // material, as NCrystal samples them with whatever physics is in use. The
  // final energies (eV) and cosines of the scattering angles are written to
  // ekin_final and mu. The seed makes the results the same each time.
  ncrystal_scatter_t sc = ncrystal_create_scatter_builtinrng64( cfgstr, 0,
                                                                seed );
  if ( !ncweb_check() )
    return 0;
  ncrystal_samplescatterisotropic_many_sz( sc, &ekin, 1, n, ekin_final, mu );
  int ok = ncweb_check();
  ncrystal_unref( &sc );
  return ok;
}

EMSCRIPTEN_KEEPALIVE const char* ncweb_textdata( const char* name )
{
  // The contents of a data file (or of what NCrystal uses as one, for names
  // like "solid::Al/2.7gcm3"). The name is as in a cfg-string, without
  // parameters.
  static char** s_data = NULL;
  if ( s_data ) {
    ncrystal_dealloc_stringlist( 5, s_data );
    s_data = NULL;
  }
  char** data = ncrystal_get_text_data( name );
  if ( !ncweb_check() )
    return NULL;
  s_data = data;
  return s_data[0];
}

EMSCRIPTEN_KEEPALIVE int ncweb_register( const char* name, const char* data )
{
  // Makes the text in data available as a data file of the given name (in
  // place of any earlier one of that name), for use in cfg-strings.
  ncrystal_register_in_mem_file_data( name, data );
  return ncweb_check();
}

EMSCRIPTEN_KEEPALIVE const char* ncweb_hklindices( const char* cfgstr,
                                                   int idx )
{
  // The Miller indices of the planes in a family of lattice planes, as the
  // JSON list [[h,k,l],...]. It holds one of (h,k,l) and (-h,-k,-l), and
  // is empty if the planes of the family are not known. The index idx is
  // the position of the family in the list of the "hkl" Info query.
  static char* s_json = NULL;
  free( s_json );
  s_json = NULL;
  ncrystal_info_t info = ncrystal_create_info( cfgstr );
  if ( !ncweb_check() )
    return NULL;
  int nhkl = ncrystal_info_nhkl( info );
  int n = 0;
  if ( ncweb_check() && idx >= 0 && idx < nhkl ) {
    int h, k, l, mult;
    double d, f2;
    ncrystal_info_gethkl( info, idx, &h, &k, &l, &mult, &d, &f2 );
    if ( ncweb_check() )
      n = mult / 2;
  }
  int* hkl = (int*)calloc( 3 * (size_t)n + 3, sizeof(int) );
  // (at most 12 characters for each index, with what separates them)
  s_json = (char*)malloc( 3 * 13 * (size_t)n + 3 );
  if ( hkl && s_json ) {
    if ( n > 0 ) {
      ncrystal_info_gethkl_allindices( info, idx, hkl, hkl + n, hkl + 2*n );
      if ( !ncweb_check() || ( !hkl[0] && !hkl[n] && !hkl[2*n] ) )
        n = 0;
    }
    char* out = s_json;
    *out++ = '[';
    for ( int i = 0; i < n; ++i )
      out += sprintf( out, "%s[%d,%d,%d]", ( i ? "," : "" ),
                      hkl[i], hkl[n+i], hkl[2*n+i] );
    *out++ = ']';
    *out = 0;
  } else {
    free( s_json );
    s_json = NULL;
    ncweb_seterror( "Out of memory" );
  }
  free( hkl );
  ncrystal_unref( &info );
  ncweb_check();
  return s_json;
}

EMSCRIPTEN_KEEPALIVE int ncweb_kernel( const char* cfgstr, unsigned idyninfo,
                                       unsigned vdoslux, double* meta,
                                       double* alpha, double* beta,
                                       double* sab )
{
  // The scattering kernel S(alpha,beta) of an entry in the list of dynamic
  // information of a material (its position in the list is idyninfo), as
  // NCrystal uses it. Kernels built from phonon spectra depend on vdoslux,
  // which is to be the value of that parameter in the cfg-string.
  //
  // The array meta, of length 3, receives the number of alpha values, the
  // number of beta values, and the temperature of the kernel (kelvin). If
  // alpha, beta and sab are not NULL, they receive the grids and the kernel
  // (sab[ibeta*nalpha+ialpha]), and must have room for them: call with NULL
  // first to get the sizes.
  ncrystal_info_t info = ncrystal_create_info( cfgstr );
  if ( !ncweb_check() )
    return 0;
  // Whether there is a kernel, and whether NCrystal gave an error:
  int found = 0;
  int failed = 0;
  if ( idyninfo < ncrystal_info_ndyninfo( info ) ) {
    double fraction, temperature, emax;
    unsigned atomidx, ditype, negrid, nalpha, nbeta;
    const double *egrid, *agrid, *bgrid, *values;
    ncrystal_dyninfo_base( info, idyninfo, &fraction, &atomidx,
                           &temperature, &ditype );
    failed = !ncweb_check();
    if ( !failed && ditype >= 2 && ditype <= 4 ) {
      found = 1;
      ncrystal_dyninfo_extract_scatknl( info, idyninfo, vdoslux, &emax,
                                        &negrid, &nalpha, &nbeta, &egrid,
                                        &agrid, &bgrid, &values );
      failed = !ncweb_check();
      if ( !failed ) {
        meta[0] = nalpha;
        meta[1] = nbeta;
        meta[2] = temperature;
        if ( alpha && beta && sab ) {
          memcpy( alpha, agrid, nalpha * sizeof(double) );
          memcpy( beta, bgrid, nbeta * sizeof(double) );
          memcpy( sab, values, (size_t)nalpha * nbeta * sizeof(double) );
        }
      }
    }
  }
  if ( !found && !failed ) {
    // (no NCrystal error to report, so one of our own)
    ncweb_seterror( "No scattering kernel for this entry" );
  }
  ncrystal_unref( &info );
  ncweb_check();
  return found && !failed;
}
