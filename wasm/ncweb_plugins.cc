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

// Plugins of NCrystal in the WebAssembly module of the website.
//
// NCrystal normally loads plugins as shared libraries, and finds their data
// files in directories. Neither is possible here. Instead the code of
// plugins is compiled into the module (see CMakeLists.txt), and is only
// switched on when asked for. Their data files are not in the module: they
// are asked for from JavaScript when NCrystal needs them, through the
// function pluginData given when the module is made. NCrystal sees them as
// usual: as "plugins::<name of plugin>/<name of file>".
//
// Plugins can not be switched off again: start the module afresh for that.
//
// Plugins can come with test functions of their own. These are not run when
// a plugin is switched on, but can be asked for (the build of the module
// does so).

#include "NCrystal/factories/NCDataSources.hh"
#include "NCrystal/factories/NCFactImpl.hh"
#include "NCrystal/plugins/NCPluginMgmt.hh"
#include <cstdlib>
#include <emscripten.h>
#include <exception>
#include <map>
#include <set>
#include <string>
#include <utility>
#include <vector>

// The plugins compiled into the module (written by CMakeLists.txt):
#include "ncweb_plugins_table.hh"

namespace NC = NCrystal;

namespace {
  // Message of the most recent error of the functions below.
  std::string& errmsg()
  {
    static std::string msg;
    return msg;
  }
  void ncweb_seterror( const char* msg )
  {
    errmsg() = msg;
  }
}

// The text of a data file of a plugin, or NULL if it can not be had. The
// result must be released with free.
EM_JS( char*, ncweb_js_plugindata, ( const char* plugin, const char* file ), {
  const get = Module['pluginData'];
  const text = get ? get( UTF8ToString(plugin), UTF8ToString(file) ) : null;
  return typeof text === 'string' ? stringToNewUTF8(text) : 0;
} );

namespace {

  // Names of the data files of the plugins switched on, by plugin. (The
  // module has a single thread, so nothing is locked.)
  std::map<std::string,std::set<std::string>>& dataFiles()
  {
    static std::map<std::string,std::set<std::string>> db;
    return db;
  }

  // The test functions which the plugins switched on came with, by plugin.
  using TestFcts = std::vector<std::pair<std::string,NC::voidfct_t>>;
  std::map<std::string,TestFcts>& testFcts()
  {
    static std::map<std::string,TestFcts> db;
    return db;
  }

  // Takes the place of the factory of the same name in NCrystal, which
  // looks in directories on disk.
  class PluginDataFactory final : public NC::FactImpl::TextDataFactory {
    // A path is "<name of plugin>/<name of file>".
    static bool known( const NC::TextDataPath& p,
                       std::string& plugin, std::string& file )
    {
      const std::string& path = p.path();
      auto idx = path.find('/');
      if ( idx == std::string::npos )
        return false;
      plugin = path.substr( 0, idx );
      file = path.substr( idx + 1 );
      auto it = dataFiles().find( plugin );
      return it != dataFiles().end() && it->second.count( file );
    }
  public:
    const char* name() const noexcept override { return "plugins"; }
    NC::Priority query( const NC::TextDataPath& p ) const override
    {
      std::string plugin, file;
      return ( known( p, plugin, file )
               ? NC::Priority{ NC::Priority::OnlyOnExplicitRequest }
               : NC::Priority{ NC::Priority::Unable } );
    }
    NC::TextDataSource produce( const NC::TextDataPath& p ) const override
    {
      std::string plugin, file;
      char* text = ( known( p, plugin, file )
                     ? ncweb_js_plugindata( plugin.c_str(), file.c_str() )
                     : nullptr );
      if ( !text )
        NCRYSTAL_THROW2( FileNotFound, "Could not get data file of plugin: "
                         << p.path() );
      std::string data( text );
      std::free( text );
      return NC::TextDataSource::createFromInMemData
        ( NC::RawStrData( std::move(data) ) );
    }
    std::vector<BrowseEntry> browse() const override
    {
      std::vector<BrowseEntry> out;
      for ( auto& e : dataFiles() )
        for ( auto& file : e.second )
          out.push_back( { e.first + "/" + file, "plugin " + e.first,
                           NC::Priority{ NC::Priority::OnlyOnExplicitRequest } } );
      return out;
    }
  };

  void switchOn( const std::string& name, const char* files )
  {
    static bool first = true;
    if ( first ) {
      NC::DataSources::enablePluginSearchPaths( false );
      NC::FactImpl::registerFactory( NC::ncmake_unique<PluginDataFactory>() );
      first = false;
    }
    // The data first, as the code of a plugin might want to use it (and
    // taken away again if the code fails):
    const bool hadData = dataFiles().count( name ) > 0;
    std::string file;
    for ( const char* c = files; ; ++c ) {
      if ( *c && *c != '\n' ) {
        file += *c;
        continue;
      }
      if ( !file.empty() )
        dataFiles()[name].insert( file );
      file.clear();
      if ( !*c )
        break;
    }
    for ( auto& loaded : NC::Plugins::loadedPlugins() )
      if ( loaded.pluginName == name )
        return;
    for ( auto e = ncweb_plugins_table; e->name; ++e ) {
      if ( name != e->name )
        continue;
      // Test functions registered meanwhile are those of this plugin:
      auto nbefore = NC::Plugins::getRegisteredPluginTestFunctions().size();
      try {
        NC::Plugins::loadBuiltinPlugin( name, e->regfct );
      } catch ( ... ) {
        if ( !hadData )
          dataFiles().erase( name );
        throw;
      }
      auto all = NC::Plugins::getRegisteredPluginTestFunctions();
      testFcts()[name].assign( all.begin() + nbefore, all.end() );
    }
  }

}

extern "C" {

  EMSCRIPTEN_KEEPALIVE const char* ncweb_error( void )
  {
    // Message of the most recent error of the functions below (do not
    // release it).
    return errmsg().c_str();
  }

  EMSCRIPTEN_KEEPALIVE int ncweb_has_plugin( const char* name )
  {
    // Whether the code of the named plugin is in the module.
    for ( auto e = ncweb_plugins_table; e->name; ++e )
      if ( std::string(name) == e->name )
        return 1;
    return 0;
  }

  EMSCRIPTEN_KEEPALIVE int ncweb_plugin( const char* name, const char* files )
  {
    // Switches the named plugin on: its code if the module has any (see
    // ncweb_has_plugin), and its data files, whose names are given
    // separated by newlines.
    try {
      switchOn( name, files );
    } catch ( std::exception& e ) {
      ncweb_seterror( e.what() );
      return 0;
    } catch ( ... ) {
      ncweb_seterror( "Unknown error" );
      return 0;
    }
    return 1;
  }

  EMSCRIPTEN_KEEPALIVE int ncweb_plugin_test( const char* name )
  {
    // Runs the test functions which the named plugin came with (it must
    // have been switched on). Returns how many there were, or -1 if one of
    // them failed.
    int n = 0;
    try {
      auto it = testFcts().find( name );
      if ( it != testFcts().end() ) {
        for ( auto& e : it->second ) {
          e.second();
          ++n;
        }
      }
    } catch ( std::exception& e ) {
      ncweb_seterror( e.what() );
      return -1;
    } catch ( ... ) {
      ncweb_seterror( "Unknown error" );
      return -1;
    }
    return n;
  }

}
