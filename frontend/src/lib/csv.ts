/** Builds a CSV file in the browser and downloads it. */
export function downloadCsv(filename: string, rows: (string | number | null | undefined)[][]) {
  // A leading ' stops spreadsheet apps from running a value as a formula
  const cell = (value: string | number | null | undefined) => {
    if (typeof value === "number") return String(value);
    const text = value ?? "";
    return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replace(/"/g, '""')}"`;
  };
  const csv = rows.map((row) => row.map(cell).join(",")).join("\r\n");
  // The byte-order mark makes Excel read accented names and symbols correctly
  const url = URL.createObjectURL(new Blob([`﻿${csv}`], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
