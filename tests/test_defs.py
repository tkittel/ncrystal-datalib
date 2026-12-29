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

import pathlib
import re

import pytest
from ncdatalib import defs, literature
from ncdatalib.errors import DataError

good = """
[[plot]]
kind = "total_xs"
cfg = ["", "temp=77K", "Al_sg225.ncmat;bragg=0"]
title = "A title"
comment = "A comment."
xmin = 1e-4
ymax = 50
extra_cfg = ["temp=600K"]

[[plot.data]]
exfor = "11782004"
divide_by = 3
note = "A note."
extra_temperatures = [293, 77.5]

[[plot.data]]
literature = "author2000_al"
extra = true
"""

def load( tmp_path, text ):
    path = tmp_path / 'Al_sg225.toml'
    path.write_text( text )
    return defs.load_file( path )

def test_load( tmp_path ):
    m = load( tmp_path, good )
    assert m.material == 'Al_sg225.ncmat'
    plot, = m.plots
    assert [ m.cfgstr( c ) for c in plot.cfg ] == [
        'stdlib::Al_sg225.ncmat', 'stdlib::Al_sg225.ncmat;temp=77K',
        'Al_sg225.ncmat;bragg=0' ]
    assert plot.title == 'A title'
    assert ( plot.xmin, plot.xmax ) == ( 1e-4, None )
    assert ( plot.ymin, plot.ymax ) == ( None, 50.0 )
    assert plot.extra_cfg == [ 'temp=600K' ]
    assert plot.data == [
        defs.DataRef( 'exfor', '11782004', 3.0, 'A note.',
                      extra_temperatures = ( 293.0, 77.5 ) ),
        defs.DataRef( 'literature', 'author2000_al', extra = True ) ]
    assert plot.data[0].is_extra_temperature( 293.6 )
    assert not plot.data[0].is_extra_temperature( 300 )
    assert not plot.data[0].is_extra_temperature( None )
    assert defs.data_ids( [ m ], 'exfor' ) == [ '11782004' ]
    assert defs.data_ids( [ m ], 'literature' ) == [ 'author2000_al' ]

@pytest.mark.parametrize( 'cfg,full', [
    ( '', 'stdlib::Al_sg225.ncmat' ),
    ( 'temp=77K;bragg=0', 'stdlib::Al_sg225.ncmat;temp=77K;bragg=0' ),
    # (complete cfg-strings start with a data name, which has no "=")
    ( 'Al_sg225.ncmat', 'Al_sg225.ncmat' ),
    ( 'stdlib::Al_sg225.ncmat;temp=77K', 'stdlib::Al_sg225.ncmat;temp=77K' ),
    ( 'gasmix::He/1bar', 'gasmix::He/1bar' ),
    ( 'freegas::He/0.17kgm3;temp=20K', 'freegas::He/0.17kgm3;temp=20K' ),
    ( 'plugins::MyPlugin/foo.laz', 'plugins::MyPlugin/foo.laz' ),
] )
def test_cfgstr( cfg, full ):
    assert defs.MaterialDef( 'Al_sg225.ncmat', [] ).cfgstr( cfg ) == full

@pytest.mark.parametrize( 'old,new,msg', [
    ( 'kind = "total_xs"', 'kind = "nosuchkind"', 'unknown kind' ),
    ( 'kind = "total_xs"', '', 'missing "kind"' ),
    ( 'comment =', 'coment =', 'unknown keys in plot' ),
    ( 'note =', 'nte =', 'unknown keys in data' ),
    ( 'xmin = 1e-4', 'xmin = 1e-4\nxmax = 1e-5', 'less than' ),
    ( 'ymax = 50', 'ymax = 0', 'positive' ),
    ( 'ymax = 50', 'yrange = [1, 50]', 'unknown keys in plot' ),
    ( 'literature = "author2000_al"', 'exfor = "11782005"\nliterature = "a"',
      'exactly one' ),
    ( 'literature = "author2000_al"', 'note = "no source"', 'exactly one' ),
    ( '"author2000_al"', '"Author 2000"', 'Invalid ID' ),
    ( '"11782004"', '"1178200"', 'Invalid EXFOR subentry' ),
    ( 'divide_by = 3', 'divide_by = 0', 'plot 1: data 1: .*positive' ),
    ( 'literature = "author2000_al"', 'exfor = "11782004"',
      'data 2: "11782004" is already in the plot' ),
    ( 'divide_by = 3', 'divide_by = true', 'invalid value of "divide_by"' ),
    ( 'divide_by = 3', 'divide_by = nan', 'invalid value of "divide_by"' ),
    ( '[293, 77.5]', '[293, 0]', 'invalid value of "extra_temperatures"' ),
    ( '[293, 77.5]', '[293, "7"]', 'invalid value of "extra_temperatures"' ),
    ( '[293, 77.5]', '[293, 293]', 'repeated value in "extra_temperatures"' ),
    ( 'author2000_al"\nextra = true', 'author2000_al"\nextra = 1',
      'invalid value of "extra"' ),
    ( '["temp=600K"]', '["temp=77K"]', 'repeated' ),
    ( '["temp=600K"]', '[1]', '"extra_cfg" must be' ),
    ( 'title = "A title"', 'title = 1', 'invalid value of "title"' ),
    ( 'xmin = 1e-4', 'xmin = true', 'invalid value of "xmin"' ),
    ( 'ymax = 50', 'ymax = inf', 'invalid value of "ymax"' ),
    ( '"temp=77K"', '""', 'repeated' ),
    ( 'cfg = [', 'cfg = [[', 'line 5' ),
    ( 'ymax = 50', 'max_shown = 6\nmax_shown_reason = "r"', 'above 6' ),
    ( 'ymax = 50', 'max_shown = 16\nmax_shown_reason = "r"', 'at most 15' ),
    ( 'ymax = 50', 'max_shown = 8', 'go together' ),
    ( 'extra = true', 'extra = true\nline = true', '"line" and' ),
    ( 'extra = true', 'extra = true\nline_reason = "r"', '"line" and' ),
    ( 'ymax = 50', 'max_shown_reason = "r"', 'go together' ),
    ( 'ymax = 50', 'max_shown = 7.5\nmax_shown_reason = "r"',
      'invalid value of "max_shown"' ),
] )
def test_invalid( tmp_path, old, new, msg ):
    assert old in good
    with pytest.raises( DataError, match = msg ) as e:
        load( tmp_path, good.replace( old, new ) )
    assert 'Al_sg225.toml' in str( e.value )


heat = """
[[plot]]
kind = "heat_capacity"
cfg = [""]
xmin = 10
xmax = 300

[[plot.data]]
literature = "author2000_al"
gamma = [0.001, 0.002]
gamma_reference = "10.1234/5678"
"""

def test_heat_capacity( tmp_path ):
    plot, = load( tmp_path, heat ).plots
    ref, = plot.data
    assert ref.gamma == ( 0.001, 0.002 )
    assert ref.gamma_reference == '10.1234/5678'
    # (without gamma, the reason why)
    text = heat.replace( 'gamma = [0.001, 0.002]\n'
                         'gamma_reference = "10.1234/5678"',
                         'gamma_reason = "An insulator."' )
    ref, = load( tmp_path, text ).plots[0].data
    assert ( ref.gamma, ref.gamma_reason ) == ( None, 'An insulator.' )
    # (entropies alike)
    plot, = load( tmp_path, heat.replace( 'kind = "heat_capacity"',
                                          'kind = "entropy"' ) ).plots
    assert ( plot.kind, plot.data[0].gamma ) == ( 'entropy', ( 0.001, 0.002 ) )

@pytest.mark.parametrize( 'old,new,msg', [
    ( 'xmax = 300', '', '"xmin" and "xmax"' ),
    ( 'gamma = [0.001, 0.002]', 'gamma = [0.002, 0.001]', 'low <= high' ),
    ( 'gamma = [0.001, 0.002]', 'gamma = [-1, 0.001]', 'low <= high' ),
    ( 'gamma = [0.001, 0.002]', 'gamma = [0.001]', 'low <= high' ),
    ( 'gamma = [0.001, 0.002]\n', '', '"gamma_reason" must say why' ),
    ( 'gamma_reference = "10.1234/5678"', '', '"gamma_reference" or' ),
    ( 'kind = "heat_capacity"', 'kind = "msd"', '"element" is needed' ),
    ( 'kind = "heat_capacity"', 'kind = "total_xs"', 'only for heat' ),
    ( 'literature = "author2000_al"',
      'literature = "author2000_al"\nelement = "Al"', '"element" is needed' ),
] )
def test_invalid_kinds( tmp_path, old, new, msg ):
    assert old in heat
    with pytest.raises( DataError, match = msg ):
        load( tmp_path, heat.replace( old, new ) )

def test_per_atom( tmp_path ):
    text = heat.replace( 'kind = "heat_capacity"', 'kind = "msd"' ).replace(
        'gamma = [0.001, 0.002]\ngamma_reference = "10.1234/5678"',
        'element = "Al"' )
    ref, = load( tmp_path, text ).plots[0].data
    assert ref.element == 'Al'
    with pytest.raises( DataError, match = '"divide_by" in a plot' ):
        load( tmp_path, text.replace( 'element', 'divide_by = 2\nelement' ) )
    # (no range of temperatures for densities of states)
    vdos = text.replace( 'kind = "msd"', 'kind = "vdos"' ).replace(
        'xmin = 10\nxmax = 300\n', '' )
    assert load( tmp_path, vdos ).plots[0].kind == 'vdos'

def test_from_vdos( tmp_path ):
    text = heat + """
[[plot.from_vdos]]
vdos = [ { literature = "author2001_al", element = "Al" } ]
extra = true
"""
    f, = load( tmp_path, text ).plots[0].from_vdos
    assert f.extra
    assert ( f.parts[0].id, f.parts[0].element ) == ( 'author2001_al', 'Al' )
    assert 'author2001_al' in defs.data_ids( [ load( tmp_path, text ) ],
                                             'literature' )
    for old, new, msg in [
            ( 'extra = true', 'x = 1', 'unknown keys in from_vdos' ),
            ( 'vdos = [', 'vdos = [ { literature = "a", element = "Al" },',
              'repeated "element"' ),
            ( ', element = "Al"', '', 'missing "element"' ),
            ( 'vdos = [ { literature = "author2001_al", element = "Al" } ]',
              'vdos = []', '"vdos" must be' ),
            ( 'kind = "heat_capacity"', 'kind = "total_xs"',
              '"from_vdos" is only for' ) ]:
        bad = text.replace( old, new )
        if 'total_xs' in new:
            bad = bad.replace( 'gamma = [0.001, 0.002]\n'
                               'gamma_reference = "10.1234/5678"\n', '' )
        with pytest.raises( DataError, match = msg ):
            load( tmp_path, bad )

def test_datafiles( tmp_path ):
    text = good + """
[[datafile]]
file = "Al_sg225_other.ncmat"
label = "Other"
reason = "A reason."

[[datafile]]
literature = "author2001_al"
label = "From elsewhere"
reason = "Another reason."
extra = true
"""
    m = load( tmp_path, text )
    ours, theirs = m.datafiles
    assert ( ours.file, ours.label, ours.reason, ours.extra ) == (
        'Al_sg225_other.ncmat', 'Other', 'A reason.', False )
    assert ( theirs.literature, theirs.extra ) == ( 'author2001_al', True )
    assert defs.datafile_names( [ m ] ) == [ 'Al_sg225_other.ncmat' ]
    assert 'author2001_al' in defs.data_ids( [ m ], 'literature' )
    for old, new, msg in [
            ( 'label = "Other"\n', '', 'missing "label"' ),
            ( 'reason = "A reason."\n', '', 'missing "reason"' ),
            ( 'file = "Al_sg225_other.ncmat"\n', '', 'exactly one of' ),
            ( 'file = "Al_sg225_other.ncmat"', 'file = "a/b.ncmat"',
              'invalid name' ),
            ( 'file = "Al_sg225_other.ncmat"', 'file = "a.cif"',
              'invalid name' ),
            ( 'literature = "author2001_al"', 'literature = "A b"',
              'Invalid ID' ),
            ( 'literature = "author2001_al"',
              'file = "Al_sg225_other.ncmat"', 'repeated' ) ]:
        with pytest.raises( DataError, match = msg ):
            load( tmp_path, text.replace( old, new ) )

def test_no_data( tmp_path ):
    # Only phonon spectra can be shown without data, and then why:
    text = """
[[plot]]
kind = "vdos"
cfg = [""]
no_data_reason = "None tabulated."
"""
    plot, = load( tmp_path, text ).plots
    assert ( plot.data, plot.no_data_reason ) == ( [], 'None tabulated.' )
    with pytest.raises( DataError, match = 'needs "no_data_reason"' ):
        load( tmp_path, text.replace( 'no_data_reason = "None tabulated."',
                                      '' ) )
    with pytest.raises( DataError, match = 'only "vdos" plots' ):
        load( tmp_path, text.replace( '"vdos"', '"total_xs"' ) )
    with pytest.raises( DataError, match = 'and only then' ):
        load( tmp_path, text + '[[plot.data]]\nliterature = "a"\n'
              'element = "Al"\n' )

dispersion = """
[[plot]]
kind = "dispersion"
directions = ["Gamma-Z", "Z-F"]

[[plot.data]]
literature = "author2000_al"

[[plot.data]]
literature = "author2001_al"
line = true
line_reason = "Dense."
vdos_of_datafile = "Al_other.ncmat"

[[plot.data]]
literature = "author2002_al"
vdos_of_cfg = ""

[[datafile]]
file = "Al_other.ncmat"
label = "Other"
reason = "A reason."
"""

def test_dispersion( tmp_path ):
    p, = load( tmp_path, dispersion ).plots
    assert ( p.cfg, p.directions ) == ( [], [ 'Gamma-Z', 'Z-F' ] )
    a, b, c = p.data
    assert ( a.vdos_of_cfg, a.vdos_of_datafile ) == ( None, '' )
    assert b.vdos_of_datafile == 'Al_other.ncmat'
    assert c.vdos_of_cfg == ''
    for old, new, msg in [
            ( 'directions = ["Gamma-Z", "Z-F"]', '', '"directions" is needed' ),
            ( '"Z-F"]', '"Z-F", "Z-F"]', 'repeated entries in "directions"' ),
            ( '"Z-F"]', '1]', '"directions" must be' ),
            ( 'directions =', 'cfg = [""]\ndirections =', 'data only' ),
            ( 'directions =', 'xmax = 1\ndirections =', 'data only' ),
            ( 'kind = "dispersion"', 'kind = "total_xs"\ncfg = [""]',
              '"directions" is needed' ),
            ( 'vdos_of_cfg = ""', 'vdos_of_cfg = ""\nvdos_of_datafile = "a"',
              'only one of' ),
            ( '"Al_other.ncmat"\n\n', '"Al_x.ncmat"\n\n',
              r'no \[\[datafile\]\]' ) ]:
        with pytest.raises( DataError, match = msg ):
            load( tmp_path, dispersion.replace( old, new ) )
    # (ends of directions, for sound velocities)
    p, = load( tmp_path, dispersion.replace(
        'directions = ["Gamma-Z", "Z-F"]', 'directions = ["Gamma-Z", "Z-F"]\n'
        'direction_vectors = { "Gamma-Z" = [0, 0, 1] }' ) ).plots
    assert p.direction_vectors == { 'Gamma-Z' : [ 0.0, 0.0, 1.0 ] }
    for ends, msg in [ ( '{ "X" = [0, 0, 1] }', 'which is not in' ),
                       ( '{ "Z-F" = [0, 0, 0] }', 'not all 0' ),
                       ( '{ "Z-F" = [0, 1] }', 'three numbers' ) ]:
        with pytest.raises( DataError, match = msg ):
            load( tmp_path, dispersion.replace(
                'directions = ["Gamma-Z", "Z-F"]',
                'directions = ["Gamma-Z", "Z-F"]\n'
                f'direction_vectors = {ends}' ) )
    with pytest.raises( DataError, match = '"Gamma" in "directions"' ):
        load( tmp_path, dispersion.replace( '"Z-F"]', '"Gamma"]' ) )
    # (tying to phonon spectra only in phonon dispersions)
    for field in ( 'vdos_of_cfg = ""', 'branch_reason = "r"' ):
        with pytest.raises( DataError, match = 'only for phonon dispersions' ):
            load( tmp_path, good.replace( 'extra = true',
                                          f'extra = true\n{field}' ) )
    p, = load( tmp_path, dispersion.replace(
        'line_reason = "Dense."', 'line_reason = "Dense."\n'
        'branch_reason = "Checked."' ) ).plots
    assert p.data[1].branch_reason == 'Checked.'

def test_summary( tmp_path ):
    text = """summary = '''
A first
paragraph.

A second one.
'''
summary_ncrystal = "4.4.7"
""" + good
    m = load( tmp_path, text )
    assert m.summary == [ 'A first paragraph.', 'A second one.' ]
    assert m.summary_ncrystal == '4.4.7'
    assert load( tmp_path, good ).summary == []
    for old, new, msg in [
            ( 'summary_ncrystal = "4.4.7"', '', 'needs "summary_ncrystal"' ),
            ( '"4.4.7"', '"4.4"', 'needs "summary_ncrystal"' ),
            ( 'A second one.', 'Two.\n\nThree.', 'more than 2 paragraphs' ),
            ( 'A second one.', 'x' * 1000, 'longer than 1000 characters' ),
            ( 'A first\nparagraph.\n\nA second one.\n', '',
              '"summary_ncrystal" without "summary"' ) ]:
        assert old in text
        with pytest.raises( DataError, match = msg ):
            load( tmp_path, text.replace( old, new ) )

def test_limits_of_linear_axes( tmp_path ):
    # (logarithmic axes: see test_invalid)
    for kind in ( 'msd', 'vdos', 'dispersion', 'uij' ):
        text = dispersion if kind == 'dispersion' else f"""
[[plot]]
kind = "{kind}"
cfg = [""]
xmin = 10
xmax = 300

[[plot.data]]
literature = "author2000_al"
""" + ( '' if kind == 'uij' else 'element = "Al"\n' )
        head = f'kind = "{kind}"\n'
        p, = load( tmp_path, text.replace(
            head, head + 'ymin = -0.5\nymax = 0\n' ) ).plots
        assert ( p.ymin, p.ymax ) == ( -0.5, 0 )
        with pytest.raises( DataError, match = '"ymin" must be less than' ):
            load( tmp_path, text.replace(
                head, head + 'ymin = 0\nymax = -0.5\n' ) )

def test_not_utf8( tmp_path ):
    path = tmp_path / 'Al_sg225.toml'
    path.write_bytes( good.replace( 'A title', '\xc5' ).encode( 'latin-1' ) )
    with pytest.raises( DataError, match = r'Al_sg225\.toml: .*utf-8' ):
        defs.load_file( path )

def test_same_as_website():
    # The kinds of plots and quantities are those of the website:
    path = ( pathlib.Path( __file__ ).parent.parent / 'web' / 'src' / 'data'
             / 'validation.ts' )
    def members( name ):
        m = re.search( rf"export type {name} =((?:\s*\|?\s*'\w+')+);",
                       path.read_text( encoding = 'utf-8' ) )
        assert m, f'type {name} not found in {path}'
        return set( re.findall( r'\w+', m[1] ) )
    assert members( 'PlotKind' ) == set( defs.plot_kinds )
    assert members( 'Quantity' ) == set( literature.quantities )
