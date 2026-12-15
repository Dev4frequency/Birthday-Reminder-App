/**
 * Turning the user's birthdays into a file they can open in Excel or Sheets.
 */

/**
 * Characters that make a spreadsheet treat a cell as a formula rather than
 * text. A name saved as `=HYPERLINK("http://evil.site","Click")` is harmless
 * everywhere in this app until the moment it is exported, at which point Excel
 * will offer to run it. Prefixing with an apostrophe is the standard defence:
 * the cell still reads as the original text, but it is unambiguously text.
 *
 * Tab and carriage return are included because Excel strips leading whitespace
 * before deciding, so " =cmd" is still treated as a formula.
 */
const FORMULA_TRIGGERS = /^[\t\r ]*[=+\-@]/;

const escapeCell = (value) => {
  if (value === null || value === undefined) return "";

  let text = String(value);
  if (FORMULA_TRIGGERS.test(text)) text = `'${text}`;

  // Quote whenever the cell could otherwise break the row apart, and double any
  // quote inside it, per RFC 4180.
  if (/["\n\r,;]/.test(text)) text = `"${text.replace(/"/g, '""')}"`;

  return text;
};

export const toCsv = (rows, columns) =>
  [
    columns.map((column) => escapeCell(column.header)).join(","),
    ...rows.map((row) =>
      columns.map((column) => escapeCell(column.value(row))).join(",")
    ),
  ].join("\r\n");

/**
 * Hands the browser a file to save.
 *
 * The leading BOM is what makes Excel read the file as UTF-8; without it, a
 * name like "José" or "आरव" opens as mojibake, which for an export whose whole
 * purpose is "these are my people's names" is a real failure, not a nicety.
 */
const UTF8_BOM = "\uFEFF";

export const downloadCsv = (filename, csv) => {
  const blob = new Blob([UTF8_BOM + csv], {
    type: "text/csv;charset=utf-8;",
  });
  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();

  // Revoked on the next tick rather than immediately: Safari has not always
  // finished reading the blob by the time click() returns.
  setTimeout(() => URL.revokeObjectURL(url), 0);
};
