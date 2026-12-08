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

// Display of data files in the NCMAT format of NCrystal.

// A stretch of the text of a data file: a heading (the first line, which
// gives the version of the format, or a line starting a section like
// "@CELL"), a comment (from a "#" to the end of the line), or the data
// itself.
export interface NcmatSpan {
  kind: 'heading' | 'comment' | 'data';
  text: string;
}

// The text of a data file as stretches of the same kind, which put
// together give the text again.
export function ncmatSpans(text: string): NcmatSpan[] {
  const spans: NcmatSpan[] = [];
  const push = (kind: NcmatSpan['kind'], part: string) => {
    if (!part) return;
    const last = spans.at(-1);
    if (last?.kind === kind) last.text += part;
    else spans.push({ kind, text: part });
  };
  const lines = text.split('\n');
  lines.forEach((line, i) => {
    const hash = line.indexOf('#');
    const code = hash < 0 ? line : line.slice(0, hash);
    const heading = i === 0 ? /^NCMAT\b/.test(code) : code.startsWith('@');
    push(heading ? 'heading' : 'data', code);
    if (hash >= 0) push('comment', line.slice(hash));
    // (line breaks go with whatever follows, or with the data)
    if (i < lines.length - 1) push('data', '\n');
  });
  return spans;
}

// The first lines of a text (at most the given number), and the number of
// lines in all.
export function firstLines(
  text: string,
  max: number,
): { text: string; total: number } {
  const lines = text.replace(/\n$/, '').split('\n');
  return {
    text: lines.length > max ? `${lines.slice(0, max).join('\n')}\n` : text,
    total: lines.length,
  };
}

// The names of the custom sections of NCMAT data (such as
// "@CUSTOM_SUPERFLUIDHE"), which hold data for plugins.
export function customSections(text: string): string[] {
  return [...text.matchAll(/^@CUSTOM_\w+/gm)].map((m) => m[0]);
}
