"use client";

import { useState, type ClipboardEvent } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/lib/format";
import type { Polygon } from "@/lib/types";
import { fromUtm, toUtm } from "@/lib/utm";
import { buttonClass } from "../ui";

type Format = "degrees" | "utm";
type Row = { first: string; second: string };

// Site plans in Abu Dhabi give UTM zone 40 north; land west of 54° E may
// also be given in zone 39.
const ZONES = [40, 39] as const;

/** The corners of an outline, without the closing copy of the first one. */
function cornersOf(shape: Polygon): number[][] {
  const ring = shape.coordinates[0] ?? [];
  const last = ring[ring.length - 1];
  const closed = ring.length > 1 && last[0] === ring[0][0] && last[1] === ring[0][1];
  return closed ? ring.slice(0, -1) : ring;
}

/** Degrees to nine places and metres to three: both about a millimetre. */
function rowsFor(shape: Polygon, format: Format, zone: number): Row[] {
  return cornersOf(shape).map((point) => {
    if (format === "degrees") return { first: point[1].toFixed(9), second: point[0].toFixed(9) };
    const [east, north] = toUtm(point, zone);
    return { first: east.toFixed(3), second: north.toFixed(3) };
  });
}

/** Read a number written with Western or Arabic-Indic digits. */
function readNumber(text: string): number | null {
  const plain = text
    .trim()
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٫,]/g, ".");
  if (!/^-?\d+(\.\d+)?$/.test(plain)) return null;
  return Number(plain);
}

const inUae = ([lon, lat]: number[]) => lon > 51 && lon < 57 && lat > 22 && lat < 27;

/** One corner as [longitude, latitude], whichever order the two numbers came in. */
function pointOf(a: number, b: number, format: Format, zone: number): number[] {
  if (format === "degrees") return a > 40 ? [a, b] : [b, a];
  // A northing in the UAE is in the millions; an easting is under one million.
  return a < b ? fromUtm([a, b], zone) : fromUtm([b, a], zone);
}

/**
 * The corners of a land outline as numbers, to type in the exact corners
 * from an ownership document or site plan.
 */
export function CornersEditor({
  shape,
  onShape,
  dict,
}: {
  shape: Polygon;
  onShape: (shape: Polygon) => void;
  dict: Dictionary;
}) {
  const t = dict.landAdmin;
  const [format, setFormat] = useState<Format>("utm");
  const [zone, setZone] = useState<number>(ZONES[0]);
  const [rows, setRows] = useState<Row[]>(() => rowsFor(shape, "utm", ZONES[0]));
  const [shown, setShown] = useState({ shape, format, zone });
  const [problem, setProblem] = useState<string | null>(null);

  // The outline changed on the map, or the numbers are wanted in another form.
  if (shown.shape !== shape || shown.format !== format || shown.zone !== zone) {
    setShown({ shape, format, zone });
    setRows(rowsFor(shape, format, zone));
    setProblem(null);
  }

  const labels = format === "degrees" ? [t.latitude, t.longitude] : [t.easting, t.northing];

  const change = (index: number, key: keyof Row, value: string) =>
    setRows((list) => list.map((row, at) => (at === index ? { ...row, [key]: value } : row)));

  // A table pasted from a document fills the corners from this one on.
  const paste = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData("text");
    const pairs = text
      .split(/\r?\n/)
      .map((line) => line.match(/[-\d٠-٩۰-۹]+(?:[.٫][\d٠-٩۰-۹]+)?/g) ?? [])
      .filter((numbers) => numbers.length >= 2)
      // A first column numbering the corners is left out.
      .map((numbers) => numbers.slice(-2));
    if (!pairs.length) return;
    event.preventDefault();
    setRows((list) => {
      const next = [...list];
      pairs.forEach(([first, second], offset) => {
        next[index + offset] = { first, second };
      });
      return next;
    });
  };

  const apply = () => {
    const filled = rows.filter((row) => row.first.trim() || row.second.trim());
    const numbers = filled.map((row) => [readNumber(row.first), readNumber(row.second)]);
    if (filled.length < 3 || numbers.some(([a, b]) => a === null || b === null)) return setProblem(t.badCorners);
    const points = numbers.map(([a, b]) => pointOf(a as number, b as number, format, zone));
    if (!points.every(inUae)) return setProblem(t.outsideUae);
    const first = points[0];
    const last = points[points.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) points.pop();
    if (points.length < 3) return setProblem(t.badCorners);
    setProblem(null);
    onShape({ type: "Polygon", coordinates: [[...points, points[0]]] });
  };

  return (
    <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h3 className="font-semibold">{t.corners}</h3>
          <p className="max-w-xl text-sm text-stone-600">{t.cornersLead}</p>
        </div>
        <div className="flex flex-wrap items-end gap-2 text-sm">
          <label className="space-y-1">
            <span className="block font-medium">{t.format}</span>
            <select
              value={format}
              onChange={(event) => setFormat(event.target.value as Format)}
              className="rounded-lg border border-stone-300 bg-white px-3 py-2"
            >
              <option value="utm">{t.utm}</option>
              <option value="degrees">{t.degrees}</option>
            </select>
          </label>
          {format === "utm" && (
            <label className="space-y-1">
              <span className="block font-medium">{t.utmZone}</span>
              <select
                value={zone}
                onChange={(event) => setZone(Number(event.target.value))}
                className="rounded-lg border border-stone-300 bg-white px-3 py-2"
              >
                {ZONES.map((value) => (
                  <option key={value} value={value}>
                    {fill(t.zoneNorth, { zone: value })}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      </div>

      <table className="w-full text-sm">
        <thead>
          <tr className="text-start text-stone-600">
            <th scope="col" className="w-16 py-1 text-start font-medium">#</th>
            <th scope="col" className="py-1 text-start font-medium">{labels[0]}</th>
            <th scope="col" className="py-1 text-start font-medium">{labels[1]}</th>
            <th scope="col" className="w-10" aria-label={t.removeCornerColumn} />
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              <td className="py-1 text-stone-500">{index + 1}</td>
              {(["first", "second"] as const).map((key, column) => (
                <td key={key} className="py-1 pe-2">
                  <input
                    value={row[key]}
                    onChange={(event) => change(index, key, event.target.value)}
                    onPaste={(event) => paste(index, event)}
                    inputMode="decimal"
                    dir="ltr"
                    aria-label={`${fill(t.corner, { n: index + 1 })}: ${labels[column]}`}
                    className="w-full rounded-md border border-stone-300 bg-white px-2 py-1.5 font-mono text-sm"
                  />
                </td>
              ))}
              <td className="py-1 text-end">
                <button
                  type="button"
                  disabled={rows.length <= 3}
                  onClick={() => setRows((list) => list.filter((_, at) => at !== index))}
                  aria-label={fill(t.removeCorner, { n: index + 1 })}
                  className="rounded-md px-2 py-1 text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ×
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {problem && (
        <p role="alert" className="text-sm text-red-800">
          {problem}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setRows((list) => [...list, { first: "", second: "" }])} className={buttonClass.small}>
          {t.addCorner}
        </button>
        <button type="button" onClick={apply} className={buttonClass.small}>
          {t.applyCorners}
        </button>
      </div>
    </div>
  );
}
