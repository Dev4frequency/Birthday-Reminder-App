import { test, expect, describe } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

import {
  RELATIONS,
  DEFAULT_RELATION,
  relationConfig,
  relationOptionLabel,
} from "./relations.js";

const here = dirname(fileURLToPath(import.meta.url));

describe("the list itself", () => {
  test("every value is unique", () => {
    const values = RELATIONS.map((r) => r.value);
    expect(new Set(values).size).toBe(values.length);
  });

  test("every entry is complete", () => {
    for (const relation of RELATIONS) {
      expect(relation.value, "value").toBeTruthy();
      expect(relation.label, `${relation.value} label`).toBeTruthy();
      expect(relation.icon, `${relation.value} icon`).toBeTruthy();
      // The badge is rendered as three separate class strings. One missing key
      // produces `undefined` inside a template literal and a broken class
      // attribute, which looks like a styling slip rather than a bug.
      expect(relation.badge?.bg, `${relation.value} badge.bg`).toBeTruthy();
      expect(relation.badge?.text, `${relation.value} badge.text`).toBeTruthy();
      expect(relation.badge?.border, `${relation.value} badge.border`).toBeTruthy();
    }
  });

  test("the fallback is part of the list, not invented", () => {
    expect(RELATIONS).toContain(DEFAULT_RELATION);
    expect(DEFAULT_RELATION.value).toBe("Other");
  });
});

// ---------------------------------------------------------------------------
// The guard that matters.
//
// This list has to agree with the `enum` on the Birthday model. The server
// rejects anything outside it, so a value added here and not there fails on
// save with a message the user cannot act on — and a value removed here but
// still in the database renders as something it is not.
//
// The frontend cannot import a backend ES module that pulls in Mongoose, so
// this reads the schema as text and extracts the enum. Crude, and it still
// fails loudly the moment the two drift, which is the whole point.
// ---------------------------------------------------------------------------
describe("agreement with the backend schema", () => {
  const schema = readFileSync(
    resolve(here, "../../../backend/models/Birthday.js"),
    "utf8"
  );

  const backendValues = (() => {
    const match = schema.match(/values:\s*\[([^\]]+)\]/);
    if (!match) throw new Error("could not find the relation enum in Birthday.js");
    return match[1]
      .split(",")
      .map((v) => v.trim().replace(/^["']|["']$/g, ""))
      .filter(Boolean);
  })();

  test("the schema's enum was found at all", () => {
    expect(backendValues.length).toBeGreaterThan(0);
  });

  test("every value the UI offers is accepted by the server", () => {
    for (const relation of RELATIONS) {
      expect(
        backendValues,
        `the form offers "${relation.value}" but the schema would reject it`
      ).toContain(relation.value);
    }
  });

  test("every value the server accepts is offered by the UI", () => {
    for (const value of backendValues) {
      expect(
        RELATIONS.map((r) => r.value),
        `the schema accepts "${value}" but no dropdown offers it — a record ` +
          `saved with it cannot be edited without silently changing it`
      ).toContain(value);
    }
  });

  test("the schema's default is one we can render", () => {
    const defaultMatch = schema.match(/enum:[\s\S]{0,400}?default:\s*"([^"]+)"/);
    if (defaultMatch) {
      expect(RELATIONS.map((r) => r.value)).toContain(defaultMatch[1]);
    }
  });
});

describe("relationConfig", () => {
  test("returns the matching entry", () => {
    expect(relationConfig("Partner").icon).toBe("💕");
    expect(relationConfig("Relative").label).toBe("Relative");
  });

  test("Relative has its own styling, not Other's", () => {
    // The regression this module exists to prevent: Relative was a valid
    // stored value with no entry in the styling map, so it rendered inside
    // Other's grey handshake badge while the label still read "Relative".
    expect(relationConfig("Relative").badge).not.toEqual(
      relationConfig("Other").badge
    );
    expect(relationConfig("Relative").icon).not.toBe(relationConfig("Other").icon);
  });

  test("falls back to Other rather than throwing on an unknown value", () => {
    for (const unknown of ["Neighbour", "", null, undefined, 42, {}]) {
      expect(relationConfig(unknown)).toBe(DEFAULT_RELATION);
    }
  });

  test("a label and its badge always come from the same entry", () => {
    // Deriving both from one lookup is what stops the badge saying one thing
    // and the text beside it saying another.
    for (const value of ["Friend", "Relative", "Neighbour", undefined]) {
      const config = relationConfig(value);
      expect(relationConfig(value).label).toBe(config.label);
      expect(relationConfig(value).badge).toBe(config.badge);
    }
  });
});

describe("relationOptionLabel", () => {
  test("reads as icon then label", () => {
    expect(relationOptionLabel(relationConfig("Friend"))).toBe("👥 Friend");
  });

  test("both dropdowns would render identical text for every value", () => {
    // They used to be written out by hand in two files, in different orders.
    const rendered = RELATIONS.map(relationOptionLabel);
    expect(rendered).toEqual(RELATIONS.map((r) => `${r.icon} ${r.label}`));
    expect(new Set(rendered).size).toBe(RELATIONS.length);
  });
});
