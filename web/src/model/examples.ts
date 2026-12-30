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

// Materials to start from (on the landing page), as cfg-strings.
// Each is checked by the tests to load in NCrystal.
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
