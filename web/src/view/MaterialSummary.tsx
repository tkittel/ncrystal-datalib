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

// The summary of a data file of the standard data library, on its page.

import type { DataFileSummary } from '../data/validation';

export function MaterialSummary({ summary }: { summary: DataFileSummary }) {
  return (
    <section class="summary" data-testid="material-summary">
      {summary.paragraphs.map((p) => (
        <p key={p}>{p}</p>
      ))}
      <p class="summary-release">Summary for NCrystal {summary.ncrystal}</p>
    </section>
  );
}
