import test from "node:test";
import assert from "node:assert/strict";

import { escapeHtml } from "../utils/escapeHtml.js";

test("ordinary names pass through unchanged", () => {
  assert.equal(escapeHtml("Priya"), "Priya");
  assert.equal(escapeHtml("Jean-Luc"), "Jean-Luc");
  assert.equal(escapeHtml("आरव"), "आरव");
});

test("tags can no longer be injected into an email body", () => {
  assert.equal(
    escapeHtml("<img src=x onerror=alert(1)>"),
    "&lt;img src=x onerror=alert(1)&gt;"
  );
});

test("the phishing shape is neutralised", () => {
  // The real attack: sign up as someone else's address with a name that closes
  // our heading and opens an attacker-controlled link, then trigger a reset
  // email to them. The result must contain no live anchor.
  const payload =
    "</h2><a href='https://evil.example'>Your account is suspended</a><h2>";
  const escaped = escapeHtml(payload);

  assert.ok(!escaped.includes("<a "));
  assert.ok(!escaped.includes("</h2>"));
  assert.ok(escaped.includes("&lt;a href=&#39;https://evil.example&#39;&gt;"));
});

test("quotes are escaped, so an attribute can't be broken out of", () => {
  assert.equal(escapeHtml(`" onmouseover="x`), "&quot; onmouseover=&quot;x");
  assert.equal(escapeHtml("it's"), "it&#39;s");
});

test("ampersands are escaped first, not double-escaped", () => {
  assert.equal(escapeHtml("Tom & Jerry"), "Tom &amp; Jerry");
  assert.equal(escapeHtml("&lt;"), "&amp;lt;");
});

test("null and undefined become an empty string rather than text", () => {
  assert.equal(escapeHtml(null), "");
  assert.equal(escapeHtml(undefined), "");
});

test("non-strings are coerced safely", () => {
  assert.equal(escapeHtml(42), "42");
});
