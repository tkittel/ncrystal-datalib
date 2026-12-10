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

// Cfg-strings for what users often need, grouped by purpose. Each is
// checked by the tests to load in NCrystal.

export interface Recipe {
  label: string;
  cfg: string;
  // What to know about it, if anything.
  note?: string;
}

export interface RecipeGroup {
  title: string;
  // About the group as a whole, if needed.
  intro?: string;
  recipes: Recipe[];
}

export const recipeGroups: RecipeGroup[] = [
  {
    title: 'Windows, containers and other parts of instruments',
    recipes: [
      { label: 'Aluminium', cfg: 'stdlib::Al_sg225.ncmat' },
      {
        label: 'Aluminium at 200 K',
        cfg: 'stdlib::Al_sg225.ncmat;temp=200K',
      },
      {
        label: 'Aluminium with a density of 2.6 g/cm³',
        cfg: 'stdlib::Al_sg225.ncmat;density=2.6gcm3',
      },
      {
        label: 'Aluminium with 95 % of its density',
        cfg: 'stdlib::Al_sg225.ncmat;density=0.95x',
        note: 'For example for a porous or powdered material.',
      },
      { label: 'Copper', cfg: 'stdlib::Cu_sg225.ncmat' },
      { label: 'Titanium', cfg: 'stdlib::Ti_sg194.ncmat' },
      { label: 'Vanadium', cfg: 'stdlib::V_sg229.ncmat' },
      {
        label: 'Alumina (sapphire, corundum)',
        cfg: 'stdlib::Al2O3_sg167_Corundum.ncmat',
      },
      { label: 'Kapton', cfg: 'stdlib::Kapton_C22H10N2O5.ncmat' },
      {
        label: 'Fused silica (quartz glass)',
        cfg: 'solid::SiO2/2.2gcm3/msd0.015at300K',
        note: 'An amorphous solid, without Bragg diffraction.',
      },
    ],
  },
  {
    title: 'Iron and steel',
    intro:
      'NCrystal has no steel as such. Iron with other elements put in its place is often good enough.',
    recipes: [
      { label: 'Iron (ferrite)', cfg: 'stdlib::Fe_sg229_Iron-alpha.ncmat' },
      {
        label: 'Stainless steel (like 304, roughly)',
        cfg: 'stdlib::Fe_sg225_Iron-gamma.ncmat;atomdb=Fe:is:0.7:Fe:0.19:Cr:0.09:Ni:0.02:Mn',
        note: 'Austenitic iron, in which 30 % of the atoms are replaced by chromium, nickel and manganese.',
      },
    ],
  },
  {
    title: 'Gases for detectors',
    intro:
      'Gas mixtures take pressure and temperature (1 atm and 20 °C if not given), and NCrystal works out the density.',
    recipes: [
      { label: 'CO₂', cfg: 'gasmix::CO2' },
      { label: 'Helium at 10 bar', cfg: 'gasmix::He/10bar' },
      {
        label: 'Helium-3 at 10 bar and 25 °C',
        cfg: 'gasmix::He/10bar/25C/He_is_He3',
      },
      {
        label: 'BF₃ enriched to 95 % boron-10, at 2 atm and 25 °C',
        cfg: 'gasmix::BF3/2atm/25C/B_is_0.95_B10_0.05_B11',
      },
      {
        label: 'Ar/CO₂ 70/30 by volume, at 1.5 atm and 250 K',
        cfg: 'gasmix::0.7xAr+0.3xCO2/1.5atm/250K',
      },
      {
        label: 'Ar/CO₂ by mass, at 1.5 atm and 250 K',
        cfg: 'gasmix::0.679xAr+0.321xCO2/massfractions/1.5atm/250K',
      },
      {
        label: 'Ar/CO₂ 70/30 with 0.1 % relative humidity',
        cfg: 'gasmix::0.7xAr+0.3xCO2/0.001relhumidity',
      },
    ],
  },
  {
    title: 'Air and vacuum',
    recipes: [
      { label: 'Air', cfg: 'gasmix::air' },
      {
        label: 'Air with 10 % relative humidity',
        cfg: 'gasmix::air/0.1relhumidity',
      },
      { label: 'Air at 0.1 atm and 150 K', cfg: 'gasmix::air/150K/0.1atm' },
      {
        label: 'Vacuum',
        cfg: 'stdlib::void.ncmat',
        note: 'A material without atoms, for where a cfg-string is needed.',
      },
    ],
  },
  {
    title: 'Water',
    recipes: [
      { label: 'Light water', cfg: 'stdlib::LiquidWaterH2O_T293.6K.ncmat' },
      {
        label: 'Heavy water',
        cfg: 'stdlib::LiquidHeavyWaterD2O_T293.6K.ncmat',
      },
    ],
  },
  {
    title: 'Plastics and other materials rich in hydrogen',
    recipes: [
      { label: 'Polyethylene (PE)', cfg: 'stdlib::Polyethylene_CH2.ncmat' },
      {
        label: 'Polyethylene at 50 °C',
        cfg: 'stdlib::Polyethylene_CH2.ncmat;temp=50C',
      },
      {
        label: 'Polyethylene with 90 % of its density',
        cfg: 'stdlib::Polyethylene_CH2.ncmat;density=0.9x',
      },
      {
        label: 'Acrylic glass (Plexiglas, Lucite, PMMA)',
        cfg: 'stdlib::AcrylicGlass_C5O2H8.ncmat',
      },
      { label: 'Epoxy', cfg: 'stdlib::Epoxy_Araldite506_C18H20O3.ncmat' },
      { label: 'Nylon 11 (PA 11)', cfg: 'stdlib::Nylon11_C11H21NO.ncmat' },
      { label: 'Nylon 12 (PA 12)', cfg: 'stdlib::Nylon12_C12H23NO.ncmat' },
      {
        label: 'Nylon 6,10 (PA 610)',
        cfg: 'stdlib::Nylon610_C16H30N2O2.ncmat',
      },
      {
        label: 'Nylon 6 or 6,6 (PA 6, PA 66)',
        cfg: 'stdlib::Nylon66or6_C12H22N2O2.ncmat',
      },
      { label: 'PEEK', cfg: 'stdlib::PEEK_C19H12O3.ncmat' },
      {
        label: 'Polycarbonate (Lexan)',
        cfg: 'stdlib::Polycarbonate_C16O3H14.ncmat',
      },
      { label: 'Polyester (PET)', cfg: 'stdlib::Polyester_C10H8O4.ncmat' },
      { label: 'Polylactide (PLA)', cfg: 'stdlib::Polylactide_C3H4O2.ncmat' },
      { label: 'Polypropylene (PP)', cfg: 'stdlib::Polypropylene_C3H6.ncmat' },
      { label: 'Polystyrene', cfg: 'stdlib::Polystyrene_C8H8.ncmat' },
      { label: 'PVC', cfg: 'stdlib::PVC_C2H3Cl.ncmat' },
      { label: 'Rubber (natural)', cfg: 'stdlib::Rubber_C5H8.ncmat' },
    ],
  },
  {
    title: 'Absorbers and shielding',
    intro:
      'Isotopes are set with "is" (e.g. 95 % boron-10). Where the crystal structure hardly matters, an amorphous solid needs only formula and density.',
    recipes: [
      {
        label: 'Boron carbide enriched to 95 % boron-10',
        cfg: 'stdlib::B4C_sg166_BoronCarbide.ncmat;atomdb=B:is:0.95:B10:0.05:B11',
      },
      {
        label: 'Boron carbide enriched to 95 % boron-10, amorphous',
        cfg: 'solid::B4C/2.383gcm3/B_is_0.95_B10_0.05_B11',
      },
      { label: 'Gadolinium oxide, amorphous', cfg: 'solid::Gd2O3/7.07gcm3' },
      {
        label: 'Gadolinium oxide with gadolinium of 90 % Gd-157, amorphous',
        cfg: 'solid::Gd2O3/7.07gcm3/Gd_is_0.9_Gd157_0.1_Gd155',
      },
      {
        label: 'Lithium fluoride enriched to 95 % lithium-6',
        cfg: 'stdlib::LiF_sg225_LithiumFlouride.ncmat;atomdb=Li:is:0.95:Li6:0.05:Li7',
      },
    ],
  },
  {
    title: 'Filters',
    recipes: [
      {
        label: 'Beryllium filter at 80 K',
        cfg: 'stdlib::Be_sg194.ncmat;temp=80K',
      },
      {
        label: 'Sapphire filter at 200 K',
        cfg: 'stdlib::Al2O3_sg167_Corundum.ncmat;bragg=0;temp=200K',
        note: 'A single crystal hardly diffracts, so Bragg diffraction is switched off: simple and fast.',
      },
    ],
  },
  {
    title: 'Mixtures and impurities',
    recipes: [
      {
        label: 'Quartz grains in heavy water, 10 % by volume',
        cfg: 'phases<0.1*stdlib::SiO2-alpha_sg154_AlphaQuartz.ncmat&0.9*stdlib::LiquidHeavyWaterD2O_T293.6K.ncmat>',
      },
      {
        label: 'Enriched gadolinium oxide in epoxy, 5 % by volume',
        cfg: 'phases<0.05*solid::Gd2O3/7.07gcm3/Gd_is_0.9_Gd157_0.1_Gd155&0.95*stdlib::Epoxy_Araldite506_C18H20O3.ncmat>',
      },
      {
        label: 'Aluminium with 0.5 % chromium atoms in its place',
        cfg: 'stdlib::Al_sg225.ncmat;atomdb=Al:is:0.995:Al:0.005:Cr',
      },
    ],
  },
  {
    title: 'Single crystals for monochromators and analysers',
    intro:
      'The mosaicity (mos) and the orientation in the laboratory (dir1, dir2) are set in the cfg-string.',
    recipes: [
      {
        label: 'Germanium (511) monochromator, 20′ mosaicity',
        cfg: 'stdlib::Ge_sg227.ncmat;mos=20.0arcmin;dir1=@crys_hkl:5,1,1@lab:0,0,1;dir2=@crys_hkl:0,-1,1@lab:0,1,0',
      },
      {
        label: 'Germanium (511), with no second direction set',
        cfg: 'stdlib::Ge_sg227.ncmat;mos=20.0arcmin;dir1=@crys_hkl:5,1,1@lab:0,0,1;dir2=@crys:1,0,0@lab:1,0,0;dirtol=180deg',
        note: 'dirtol=180deg lets the crystal turn freely about the first direction.',
      },
      {
        label: 'Pyrolytic graphite (002) monochromator, 20′ mosaicity',
        cfg: 'stdlib::C_sg194_pyrolytic_graphite.ncmat;mos=20.0arcmin;dir1=@crys_hkl:0,0,2@lab:0,0,1;dir2=@crys_hkl:1,0,0@lab:0,1,0',
      },
      {
        label: 'Graphite powder',
        cfg: 'stdlib::C_sg194_pyrolytic_graphite.ncmat',
      },
    ],
  },
  {
    title: 'For tests',
    recipes: [
      {
        label: 'Aluminium as a free gas at 200 K',
        cfg: 'freegas::Al/2.7gcm3;temp=200K',
        note: 'Atoms moving freely: no realistic physics, for tests and debugging only.',
      },
    ],
  },
];

// Materials to start from (on the landing page), as cfg-strings.
export const examples = [
  { label: 'Aluminium', cfg: 'stdlib::Al_sg225.ncmat' },
  { label: 'Aluminium at 600 K', cfg: 'stdlib::Al_sg225.ncmat;temp=600K' },
  { label: 'Light water', cfg: 'stdlib::LiquidWaterH2O_T293.6K.ncmat' },
  { label: 'Polyethylene', cfg: 'stdlib::Polyethylene_CH2.ncmat' },
  { label: 'Alpha iron', cfg: 'stdlib::Fe_sg229_Iron-alpha.ncmat' },
  { label: 'Humid air', cfg: 'gasmix::air/0.5relhumidity' },
  {
    label: 'Aluminium + 5 vol.% corundum',
    cfg: 'phases<0.95*stdlib::Al_sg225.ncmat&0.05*stdlib::Al2O3_sg167_Corundum.ncmat>',
  },
];
