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

// Implementation of the engine calls on top of the WebAssembly module. Used
// in the worker, and directly in unit tests.

import type {
  BuildInfo,
  CfgParamGroup,
  CrossSections,
  EngineCalls,
  Histogram,
  MaterialEntry,
  MiniMCResult,
} from './api';
import type { NCWebModule } from './generated/ncrystal.mjs';

// Entry of the "browsedb" JSON query (only the fields used here).
interface BrowseEntry {
  name: string;
  hidden: boolean;
  comments: string[];
}

// Results of the "mmc" JSON queries (only the fields used here).
interface RawHist {
  stats: { integral: number; minfilled: number; maxfilled: number };
  bindata: { xmin: number; xmax: number; content: number[] };
}
interface RawMiniMC {
  input: {
    geom: { cfgstr: string; decoded: { short_description: string } };
    src: { cfgstr: string; metadata: { energy_description: string } };
  };
  output: {
    tally: Record<
      string,
      { total: RawHist; breakdown?: Record<string, RawHist> }
    >;
    metadata: { provided: { weight: number }; tallied: { weight: number } };
  };
}
// Result of the "matcfg doc" JSON query (only the fields used here).
interface RawCfgDoc {
  group_description: string;
  parameters: {
    name: string;
    type: string;
    allowed_input_units?: string | null;
    default_value_str?: string;
    description: string;
  }[];
}
interface RawTallyDoc {
  hists: Record<string, { short_descr: string; unit: string }>;
}

function histogram({ bindata }: RawHist): Histogram {
  return { xmin: bindata.xmin, xmax: bindata.xmax, content: bindata.content };
}

export class Core implements EngineCalls {
  readonly #mod: NCWebModule;
  readonly #buildInfo: BuildInfo;
  #tallyDoc?: RawTallyDoc;

  constructor(mod: NCWebModule, buildInfo: BuildInfo) {
    this.#mod = mod;
    this.#buildInfo = buildInfo;
    mod._ncweb_init();
  }

  buildInfo(): BuildInfo {
    return {
      ...this.#buildInfo,
      version: this.#mod.UTF8ToString(this.#mod._ncweb_version()),
    };
  }

  listMaterials(): MaterialEntry[] {
    const entries = this.#query(['util', 'browsedb', 'stdlib', 'cheap']);
    return (entries as BrowseEntry[])
      .filter((e) => !e.hidden)
      .map((e) => ({
        name: e.name,
        description: e.comments.find((line) => line.trim())?.trim() ?? '',
        comments: e.comments,
      }));
  }

  crossSections(cfgstr: string, ekin: Float64Array): CrossSections {
    const mod = this.#mod;
    const n = ekin.length;
    return this.#withString(cfgstr, (cfgptr) => {
      // One buffer for the three arrays (ekin, scatter, absorption):
      const buf = mod._malloc(3 * n * 8);
      try {
        const i0 = buf / 8;
        mod.HEAPF64.set(ekin, i0);
        const ok = mod._ncweb_xsect(
          cfgptr,
          n,
          buf,
          buf + n * 8,
          buf + 2 * n * 8,
        );
        if (!ok) throw this.#error();
        const heap = mod.HEAPF64;
        return {
          ekin,
          scatter: heap.slice(i0 + n, i0 + 2 * n),
          absorption: heap.slice(i0 + 2 * n, i0 + 3 * n),
        };
      } finally {
        mod._free(buf);
      }
    });
  }

  dump(cfgstr: string): string {
    return this.#withString(cfgstr, (cfgptr) =>
      this.#takeString(this.#mod._ncweb_dump(cfgptr)),
    );
  }

  cfgParams(): CfgParamGroup[] {
    const doc = this.#query(['matcfg', 'doc', 'json']) as RawCfgDoc[];
    return doc.map((group) => ({
      title: group.group_description,
      params: group.parameters.map((p) => ({
        name: p.name,
        type: p.type,
        units: p.allowed_input_units ?? null,
        defaultValue: p.default_value_str ?? null,
        description: p.description,
      })),
    }));
  }

  normaliseCfg(cfgstr: string): string {
    return this.#query(['matcfg', 'normalise', cfgstr]) as string;
  }

  miniMC(cfgstr: string, scenario: string, tallies: string[]): MiniMCResult {
    this.#tallyDoc ??= this.#query(['mmc', 'cfgdoc', 'tally']) as RawTallyDoc;
    const doc = this.#tallyDoc.hists;
    const enginecfg = `tally=${tallies.join(',')}`;
    const raw = this.#query(['mmc', 'run', cfgstr, scenario, enginecfg]);
    const { input, output } = raw as RawMiniMC;
    return {
      cfgstr,
      geomcfg: input.geom.cfgstr,
      srccfg: input.src.cfgstr,
      geometry: input.geom.decoded.short_description,
      energy: input.src.metadata.energy_description,
      sent: output.metadata.provided.weight,
      leaving: output.metadata.tallied.weight,
      tallies: tallies.flatMap((name) => {
        const tally = output.tally[name];
        if (!tally) return [];
        const { integral, minfilled, maxfilled } = tally.total.stats;
        return {
          name,
          description: doc[name]?.short_descr ?? name,
          unit: doc[name]?.unit ?? '',
          filled: integral > 0 ? [minfilled, maxfilled] : null,
          total: histogram(tally.total),
          parts: Object.entries(tally.breakdown ?? {}).map(([part, h]) => ({
            name: part,
            sum: h.stats.integral,
            hist: histogram(h),
          })),
        };
      }),
    };
  }

  // NCrystal JSON query, returning the decoded result.
  #query(items: string[]): unknown {
    if (items.some((item) => item.includes('\x07')))
      throw new Error('Invalid character in query');
    return this.#withString(items.join('\x07'), (ptr) =>
      JSON.parse(this.#takeString(this.#mod._ncweb_query(ptr))),
    );
  }

  // Calls fn with a pointer to a temporary copy of str.
  #withString<T>(str: string, fn: (ptr: number) => T): T {
    const ptr = this.#mod.stringToNewUTF8(str);
    try {
      return fn(ptr);
    } finally {
      this.#mod._free(ptr);
    }
  }

  // Converts and releases a string returned by the module (0 means error).
  #takeString(ptr: number): string {
    if (!ptr) throw this.#error();
    try {
      return this.#mod.UTF8ToString(ptr);
    } finally {
      this.#mod._ncweb_free(ptr);
    }
  }

  #error(): Error {
    return new Error(this.#mod.UTF8ToString(this.#mod._ncweb_error()));
  }
}
