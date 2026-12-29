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

// Neutron unit conversions, and physical constants.

// Boltzmann constant (eV/K).
export const kBoltzmann = 8.617333262e-5;

// Reduced Planck constant (meV s).
export const hbar = 6.582119569e-13;

// Mass of the neutron (u).
export const neutronMass = 1.00866491595;

// Energy (eV) times wavelength (angstrom) squared, as in NCrystal:
const ekinWlSq = 0.081804209605330899;

export function ekin2wl(ekin: number): number {
  return Math.sqrt(ekinWlSq / ekin);
}

export function wl2ekin(wl: number): number {
  return ekinWlSq / (wl * wl);
}
