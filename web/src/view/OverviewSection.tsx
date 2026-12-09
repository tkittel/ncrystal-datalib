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

import { useEffect, useMemo, useState } from 'preact/hooks';
import type { CrossSections, Engine, MaterialInfo } from '../engine/api';
import { type ScatterComponent, type XVar, xsPlot } from '../model/xsplot';
import { Properties } from './InfoSection';
import { PlotView } from './PlotView';
import { XVarChoice } from './XsSection';

interface Props {
  engine: Engine;
  cfg: string;
  // The cross sections of the cfg-string, with the parts of the scattering
  // (while being calculated, no cross sections and fewer parts).
  xs: CrossSections | undefined;
  components: ScatterComponent[];
  // Whether all parts of the scattering are among them.
  complete: boolean;
  xvar: XVar;
  onXVar: (xvar: XVar) => void;
}

// What is shown first: the cross sections of a material and its main
// properties. The other views have more of each.
export function OverviewSection(props: Props) {
  const { engine, cfg, xs, components, xvar } = props;
  // (with the cfg-string it is of, so that nothing of the material before
  // is shown, while the plot stays to be drawn again)
  const [result, setResult] = useState<{
    cfg: string;
    info?: MaterialInfo;
    error?: string;
  }>();

  useEffect(() => {
    const abort = new AbortController();
    const done = (r: { info?: MaterialInfo; error?: string }) =>
      abort.signal.aborted || setResult({ cfg, ...r });
    engine.materialInfo(cfg, { maxPlanes: 0 }, abort.signal).then(
      (info) => done({ info }),
      (e: Error) => done({ error: e.message }),
    );
    return () => abort.abort();
  }, [engine, cfg]);
  const { info, error } = result?.cfg === cfg ? result : {};
  const plot = useMemo(
    () => xs && xsPlot(xs, xvar, cfg, components),
    [xs, xvar, cfg, components],
  );

  return (
    // (laid out like the information view)
    <section class="info overview" data-testid="overview">
      <XVarChoice value={xvar} onChange={props.onXVar} />
      <PlotView spec={plot} testid="xs-plot" partial={!props.complete} />
      {error && <p class="status" data-state="error">{`Error: ${error}`}</p>}
      {info && <Properties info={info} />}
    </section>
  );
}
