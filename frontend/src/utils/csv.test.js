import { test, expect, describe, vi, beforeEach, afterEach } from "vitest";

import { toCsv, downloadCsv } from "./csv.js";

// A single-column sheet is the clearest way to see what one cell became.
const cell = (value) => toCsv([{ value }], [{ header: "H", value: (r) => r.value }]).split("\r\n")[1];

// ---------------------------------------------------------------------------
// Spreadsheet formula injection.
//
// Nothing in this app ever evaluates a birthday's name. Excel and Google Sheets
// do. A contact saved as =HYPERLINK("http://evil.site","Click") is inert text
// on every screen until the moment the owner exports their list and opens it,
// at which point the spreadsheet offers to run it — and the owner has every
// reason to trust a file they exported themselves.
//
// The defence is the apostrophe prefix: the cell still displays the original
// text, but is unambiguously text.
// ---------------------------------------------------------------------------
describe("formula injection", () => {
  const TRIGGERS = ["=", "+", "-", "@"];

  for (const char of TRIGGERS) {
    test(`a cell starting with "${char}" is neutralised`, () => {
      expect(cell(`${char}cmd|' /C calc'!A0`)).toBe(`'${char}cmd|' /C calc'!A0`);
    });
  }

  // Excel strips leading whitespace *before* deciding whether a cell is a
  // formula, so " =cmd" is still a formula. A check anchored at ^[=+\-@]
  // would miss every one of these.
  for (const char of TRIGGERS) {
    test(`a leading space does not smuggle "${char}" through`, () => {
      expect(cell(` ${char}SUM(1+1)`)).toBe(`' ${char}SUM(1+1)`);
    });
    test(`a leading tab does not smuggle "${char}" through`, () => {
      expect(cell(`\t${char}SUM(1+1)`)).toBe(`'\t${char}SUM(1+1)`);
    });
    test(`a leading carriage return does not smuggle "${char}" through`, () => {
      // A \r also triggers RFC 4180 quoting, hence the surrounding quotes.
      expect(cell(`\r${char}SUM(1+1)`)).toBe(`"'\r${char}SUM(1+1)"`);
    });
  }

  test("the real-world HYPERLINK payload is neutralised", () => {
    const payload = '=HYPERLINK("http://evil.site","Click me")';
    const out = cell(payload);
    expect(out.startsWith("\"'=HYPERLINK")).toBe(true);
    expect(out).not.toMatch(/^=/);
  });

  test("a DDE payload is neutralised", () => {
    expect(cell("@SUM(1+9)*cmd|' /C calc'!A0")).toMatch(/^'@/);
  });

  test("a formula character anywhere other than the start is left alone", () => {
    // "Anne-Marie" and "Jean-Luc" must not grow an apostrophe.
    expect(cell("Anne-Marie")).toBe("Anne-Marie");
    expect(cell("A+B Consulting")).toBe("A+B Consulting");
    expect(cell("me@example.com")).toBe("me@example.com");
    expect(cell("2+2=4")).toBe("2+2=4");
  });

  test("ordinary names pass through untouched", () => {
    for (const name of ["Aarav", "José", "आरव", "O'Brien", "李雷", "Zoë"]) {
      expect(cell(name)).toBe(name);
    }
  });
});

// ---------------------------------------------------------------------------
// RFC 4180 quoting. Without it a note containing a comma silently shifts every
// later column by one, which corrupts the export rather than breaking it —
// the worst failure mode, because nobody notices.
// ---------------------------------------------------------------------------
describe("RFC 4180 quoting", () => {
  test("a comma forces quoting", () => {
    expect(cell("Smith, John")).toBe('"Smith, John"');
  });

  test("a semicolon forces quoting, for locales that split on it", () => {
    expect(cell("Smith; John")).toBe('"Smith; John"');
  });

  test("an embedded quote is doubled and the cell quoted", () => {
    expect(cell('He said "hi"')).toBe('"He said ""hi"""');
  });

  test("a newline forces quoting so the row survives", () => {
    expect(cell("line one\nline two")).toBe('"line one\nline two"');
  });

  test("a carriage return forces quoting", () => {
    expect(cell("a\rb")).toBe('"a\rb"');
  });

  test("a plain cell is not quoted needlessly", () => {
    // Over-quoting is not a correctness bug, but it is noise in the file, and
    // asserting it pins the current behaviour.
    expect(cell("Aarav Sharma")).toBe("Aarav Sharma");
  });

  test("a cell that both triggers a formula and needs quoting gets both", () => {
    expect(cell("=a,b")).toBe('"\'=a,b"');
  });
});

// ---------------------------------------------------------------------------
// Empties. A birthday with no note must produce an empty cell, not the string
// "null" or "undefined" — which is what String(value) alone would have done.
// ---------------------------------------------------------------------------
describe("empty values", () => {
  test("null becomes an empty cell", () => {
    expect(cell(null)).toBe("");
  });
  test("undefined becomes an empty cell", () => {
    expect(cell(undefined)).toBe("");
  });
  test("an empty string stays empty", () => {
    expect(cell("")).toBe("");
  });
  test("the number zero is kept, not treated as empty", () => {
    expect(cell(0)).toBe("0");
  });
  test("false is kept", () => {
    expect(cell(false)).toBe("false");
  });
});

// ---------------------------------------------------------------------------
// Structure.
// ---------------------------------------------------------------------------
describe("document structure", () => {
  const COLUMNS = [
    { header: "Name", value: (r) => r.name },
    { header: "Birth date", value: (r) => r.birthdate },
    { header: "Note", value: (r) => r.note },
  ];

  test("the header row comes first and matches the column order", () => {
    const csv = toCsv([], COLUMNS);
    expect(csv).toBe("Name,Birth date,Note");
  });

  test("rows are separated by CRLF, as the spec requires", () => {
    const csv = toCsv(
      [
        { name: "A", birthdate: "1990-01-01", note: "" },
        { name: "B", birthdate: "1991-02-02", note: "" },
      ],
      COLUMNS
    );
    expect(csv.split("\r\n")).toEqual([
      "Name,Birth date,Note",
      "A,1990-01-01,",
      "B,1991-02-02,",
    ]);
  });

  test("an empty list still produces a usable file with headers", () => {
    expect(toCsv([], COLUMNS).split("\r\n")).toHaveLength(1);
  });

  test("a header that needs escaping is escaped too", () => {
    expect(toCsv([], [{ header: "=Name", value: () => "" }])).toBe("'=Name");
  });

  test("every row has the same number of columns, even with commas inside", () => {
    const csv = toCsv(
      [{ name: "Smith, John", birthdate: "1990-01-01", note: "a,b,c" }],
      COLUMNS
    );
    const row = csv.split("\r\n")[1];
    // Count only the commas that sit outside quotes.
    let depth = 0;
    let separators = 0;
    for (const ch of row) {
      if (ch === '"') depth ^= 1;
      else if (ch === "," && !depth) separators += 1;
    }
    expect(separators).toBe(COLUMNS.length - 1);
  });
});

// ---------------------------------------------------------------------------
// downloadCsv. The BOM is the difference between "José" and "JosÃ©" when the
// file is opened in Excel, which for an export of people's names is a real
// failure rather than a nicety.
// ---------------------------------------------------------------------------
describe("downloadCsv", () => {
  let created;

  beforeEach(() => {
    created = [];
    // `globalThis`, not `global`: this code is linted with browser globals and
    // runs under jsdom, and `global` is a Node-only name.
    globalThis.URL.createObjectURL = vi.fn((blob) => {
      created.push(blob);
      return "blob:fake";
    });
    globalThis.URL.revokeObjectURL = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  test("the file starts with a UTF-8 BOM", async () => {
    downloadCsv("birthdays.csv", "Name\r\nJosé");

    // Assert on the BYTES, not on blob.text().
    //
    // `Blob.text()` performs a UTF-8 decode, and that algorithm strips a
    // leading BOM — so reading the blob as text and checking charCodeAt(0)
    // reports the first real character and makes a correct implementation look
    // broken. The BOM only exists on the wire, which is exactly where Excel
    // looks for it.
    const bytes = new Uint8Array(await created[0].arrayBuffer());
    expect([bytes[0], bytes[1], bytes[2]]).toEqual([0xef, 0xbb, 0xbf]);

    const text = await created[0].text();
    expect(text).toContain("José");
  });

  test("the BOM is written once, not once per call", async () => {
    downloadCsv("a.csv", "Name");
    downloadCsv("b.csv", "Name");
    for (const blob of created) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      expect(bytes[3]).not.toBe(0xef); // no second BOM glued on
    }
  });

  test("the blob is declared as UTF-8 CSV", () => {
    downloadCsv("birthdays.csv", "Name");
    expect(created[0].type).toBe("text/csv;charset=utf-8;");
  });

  test("the anchor is removed again, leaving no stray node behind", () => {
    const before = document.body.childElementCount;
    downloadCsv("birthdays.csv", "Name");
    expect(document.body.childElementCount).toBe(before);
  });

  test("the object URL is revoked, so the blob can be collected", async () => {
    vi.useFakeTimers();
    downloadCsv("birthdays.csv", "Name");
    expect(URL.revokeObjectURL).not.toHaveBeenCalled(); // deferred a tick
    vi.runAllTimers();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith("blob:fake");
    vi.useRealTimers();
  });
});
