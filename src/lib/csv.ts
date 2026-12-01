/**
 * CSV in and out, matched to the scoring system on the other side of the event.
 *
 * In : its Export points panel writes "Team number,Team name,Total points".
 * Out: its Spend panel reads the first column as the team number and the last
 *      column as the points, skipping a header row. So we write "team,points".
 *
 * The splitter and the header-detection below mirror the scoring system's
 * lib/scoring/csv.ts on purpose. Keep them in step if that file changes.
 */

const esc = (v: string | number) => {
  const s = String(v ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(header: (string | number)[], rows: (string | number)[][]): string {
  return [header.map(esc).join(","), ...rows.map((r) => r.map(esc).join(","))].join("\r\n");
}

/** Downloads text as a CSV file, with a BOM so Excel reads it as UTF-8. */
export function download(name: string, text: string) {
  const url = URL.createObjectURL(
    new Blob(["﻿" + text], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

/** Minimal CSV line splitter that understands quotes, commas, semicolons and tabs. */
export function splitCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === "," || ch === ";" || ch === "\t") {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim());
}

export interface ImportRow {
  number: number;
  name: string | null;
  points: number;
}

/**
 * Reads the scoring system's points export.
 * First column is the team number, last is the points. A name in between is
 * used for teams this system has not seen before. A header row is skipped.
 */
export function parsePoints(text: string): { rows: ImportRow[]; errors: string[] } {
  const rows: ImportRow[] = [];
  const errors: string[] = [];
  const seen = new Set<number>();

  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());

  lines.forEach((line, idx) => {
    const cells = splitCsvLine(line);
    const num = Number(cells[0]);
    const pts = Number(cells.length > 1 ? cells[cells.length - 1] : NaN);

    // A first line that is not two numbers is the header.
    if (idx === 0 && (Number.isNaN(num) || Number.isNaN(pts))) return;

    if (Number.isNaN(num) || Number.isNaN(pts)) {
      errors.push(`Line ${idx + 1}: needs a team number and a points figure.`);
      return;
    }
    if (!Number.isInteger(num)) {
      errors.push(`Line ${idx + 1}: "${cells[0]}" is not a team number.`);
      return;
    }
    if (pts < 0) {
      errors.push(`Line ${idx + 1}: team ${num} has negative points.`);
      return;
    }
    if (seen.has(num)) {
      errors.push(`Line ${idx + 1}: team ${num} appears more than once.`);
      return;
    }
    seen.add(num);

    // Any middle column is the name. With only two columns there is no name.
    const name = cells.length > 2 ? cells.slice(1, -1).join(" ").trim() || null : null;
    rows.push({ number: num, name, points: Math.round(pts * 100) / 100 });
  });

  return { rows, errors };
}
