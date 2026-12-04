import test from "node:test";
import assert from "node:assert/strict";
import {csvCell, fitWithin, formatPricing, isValidSlug, monthStart, moveId, parseMoney, parsePricing, randomCode, slugify, toCsv} from "../lib/admin-fields.mjs";

test("slugify makes a safe web address from a name", () => {
  assert.equal(slugify("Kaveri Kitchen, Adyar"), "kaveri-kitchen-adyar");
  assert.equal(slugify("  Café & Bar  "), "cafe-and-bar");
  assert.equal(slugify("Biryani!!!"), "biryani");
  assert.equal(slugify("சரவணா"), "", "non-Latin names give nothing, so staff must type an address");
  assert.ok(slugify("x".repeat(80)).length <= 60);
  assert.ok(!slugify("a-".repeat(40)).endsWith("-"), "trimmed addresses never end in a hyphen");
});

test("isValidSlug matches the database rule", () => {
  for (const ok of ["menu", "kaveri-kitchen", "a1-b2"]) assert.equal(isValidSlug(ok), true, ok);
  for (const bad of ["ab", "Kaveri", "double--hyphen", "-start", "end-", "has space", "x".repeat(61), 5, null]) assert.equal(isValidSlug(bad), false, String(bad));
});

test("parseMoney accepts rupee formats and rejects the rest", () => {
  assert.equal(parseMoney("220"), 220);
  assert.equal(parseMoney("₹1,250.50"), 1250.5);
  assert.equal(parseMoney(" Rs. 99 "), 99);
  assert.equal(parseMoney("2.125"), 2.125, "three decimals for currencies such as BHD");
  assert.equal(parseMoney(""), null);
  assert.equal(parseMoney(null), null);
  for (const bad of ["-5", "abc", "1.2345", "1e3", "12.3.4"]) assert.ok(Number.isNaN(parseMoney(bad)), bad);
});

test("event pricing lines round-trip and skip incomplete lines", () => {
  const entries = parsePricing("Adults | ₹1,499\nKids|₹799\n\nno separator\n | missing label");
  assert.deepEqual(entries, [{label: "Adults", value: "₹1,499"}, {label: "Kids", value: "₹799"}]);
  assert.deepEqual(parsePricing(formatPricing(entries)), entries);
  assert.equal(formatPricing(null), "");
});

test("random QR codes fit the database rule and avoid look-alike characters", () => {
  for (let i = 0; i < 200; i++) {
    const code = randomCode();
    assert.match(code, /^[a-z0-9]{4,16}$/);
    assert.doesNotMatch(code, /[01ilo]/);
  }
  assert.equal(randomCode(() => 0), "aaaaaaaa");
  assert.equal(randomCode(() => 0.9999), "99999999");
});

test("CSV cells are quoted and spreadsheet formulas are neutralised", () => {
  assert.equal(csvCell("Priya"), "Priya");
  assert.equal(csvCell('Say "hi", please'), '"Say ""hi"", please"');
  assert.equal(csvCell("=HYPERLINK(\"x\")"), "\"'=HYPERLINK(\"\"x\"\")\"");
  assert.equal(csvCell("+919876543210"), "'+919876543210");
  assert.equal(csvCell("@cmd"), "'@cmd");
  assert.equal(csvCell(null), "");
  assert.equal(toCsv([["a", "b"], ["c,d", 1]]), 'a,b\r\n"c,d",1\r\n');
});

test("moveId reorders one place and ignores moves past either end", () => {
  assert.deepEqual(moveId(["a", "b", "c"], "b", -1), ["b", "a", "c"]);
  assert.deepEqual(moveId(["a", "b", "c"], "b", 1), ["a", "c", "b"]);
  assert.deepEqual(moveId(["a", "b", "c"], "a", -1), ["a", "b", "c"]);
  assert.deepEqual(moveId(["a", "b", "c"], "c", 1), ["a", "b", "c"]);
  assert.deepEqual(moveId(["a"], "missing", 1), ["a"]);
});

test("monthStart reads the month picker value", () => {
  assert.equal(monthStart("2026-12"), "2026-12-01");
  assert.equal(monthStart("2026-02-14"), "2026-02-01");
  for (const bad of ["2026-13", "2026-00", "December", "", undefined]) assert.equal(monthStart(bad), null, String(bad));
});

test("fitWithin shrinks photos to the longest side and never enlarges", () => {
  assert.deepEqual(fitWithin(4032, 3024, 1200), {width: 1200, height: 900});
  assert.deepEqual(fitWithin(3024, 4032, 1200), {width: 900, height: 1200});
  assert.deepEqual(fitWithin(800, 600, 1200), {width: 800, height: 600});
  assert.deepEqual(fitWithin(10000, 10, 1200), {width: 1200, height: 1});
  assert.deepEqual(fitWithin(0, 600, 1200), {width: 0, height: 0});
});
