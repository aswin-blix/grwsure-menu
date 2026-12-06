import test from "node:test";
import assert from "node:assert/strict";
import {GUEST_SEGMENTS, MAX_TABLE_CODES, billName, byLabel, seatsLine, csvCell, tableLabels, inSegment, segmentFrom, fitWithin, formatOptions, formatPricing, isValidSlug, monthStart, moveId, parseBulkDishes, parseMoney, parseOptions, parsePricing, parseTime, randomCode, slugify, strongEnough, temporaryPassword, toCsv} from "../lib/admin-fields.mjs";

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

test("dish sizes read one per line or separated by slashes, and round-trip", () => {
  assert.deepEqual(parseOptions("Half | 180\nFull | 320"), {options: [{label: "Half", price: 180}, {label: "Full", price: 320}], error: null});
  assert.deepEqual(parseOptions("Half 180 / Full ₹320.50").options, [{label: "Half", price: 180}, {label: "Full", price: 320.5}]);
  assert.deepEqual(parseOptions("Small Rs. 99").options, [{label: "Small", price: 99}]);
  assert.deepEqual(parseOptions(""), {options: [], error: null});
  assert.deepEqual(parseOptions(formatOptions([{label: "Quarter", price: 120}, {label: "Full", price: 400}])).options, [{label: "Quarter", price: 120}, {label: "Full", price: 400}]);
  assert.equal(formatOptions(null), "");
});

test("dish sizes refuse missing names, missing prices, duplicates and too many", () => {
  assert.match(parseOptions("180").error, /name each size/);
  assert.match(parseOptions("Half |").error, /give "Half" a price/);
  assert.match(parseOptions("Half | abc").error, /give "Half" a price/);
  assert.match(parseOptions("Half 1\nhalf 2").error, /listed twice/);
  assert.match(parseOptions("a 1/b 2/c 3/d 4/e 5/f 6/g 7").error, /at most 6/);
  assert.match(parseOptions("x".repeat(31) + " | 5").error, /under 30/);
});

test("pasted dishes: headings make categories, cells split on | or tabs", () => {
  const result = parseBulkDishes([
    "Paneer Tikka | 220 | veg | Grilled cottage cheese",
    "",
    "Biryani:",
    "Chicken Biryani | Half 180 / Full 320 | non-veg",
    "Egg Biryani | 160 | Egg",
    "# Drinks",
    "Filter Coffee\t40\tv\tStrong, with chicory",
    "Lime Soda",
  ].join("\n"));
  assert.deepEqual(result.errors, []);
  assert.equal(result.count, 5);
  assert.deepEqual(result.groups.map(g => g.category), [null, "Biryani", "Drinks"]);
  assert.deepEqual(result.groups[0].dishes[0], {name: "Paneer Tikka", detail: "Grilled cottage cheese", price: 220, options: [], veg: true, tags: []});
  assert.deepEqual(result.groups[1].dishes[0].options, [{label: "Half", price: 180}, {label: "Full", price: 320}]);
  assert.equal(result.groups[1].dishes[0].price, null);
  assert.deepEqual([result.groups[1].dishes[1].veg, result.groups[1].dishes[1].tags], [false, ["egg"]]);
  assert.deepEqual(result.groups[2].dishes[0], {name: "Filter Coffee", detail: "Strong, with chicory", price: 40, options: [], veg: true, tags: []});
  assert.deepEqual(result.groups[2].dishes[1], {name: "Lime Soda", detail: "", price: null, options: [], veg: null, tags: []});
});

test("pasted dishes: a repeated heading adds to the same category; a spreadsheet header row is skipped", () => {
  const result = parseBulkDishes("Name\tPrice\tType\tDescription\nStarters:\nGobi 65 | 150\nMains:\nDal | 120\nstarters:\nChilli Gobi | 160");
  assert.deepEqual(result.errors, []);
  assert.deepEqual(result.groups.map(g => [g.category, g.dishes.map(d => d.name)]), [["Starters", ["Gobi 65", "Chilli Gobi"]], ["Mains", ["Dal"]]]);
});

test("pasted dishes: every problem is reported with its line number", () => {
  const result = parseBulkDishes("Starters:\n | 100\nGobi 65 | cheap\nGobi | 10 | fish\nDal | 50\ndal | 60\n:\n" + "x".repeat(81));
  assert.deepEqual(result.errors.map(e => e.line), [2, 3, 4, 6, 7, 8]);
  assert.match(result.errors[1].message, /price of "Gobi 65"/);
  assert.match(result.errors[2].message, /veg, non-veg, egg or blank/);
  assert.match(result.errors[3].message, /listed twice/);
  assert.equal(result.count, 1, "only valid lines are counted");
  const many = parseBulkDishes(Array.from({length: 301}, (_, i) => `Dish ${i} | 10`).join("\n"));
  assert.match(many.errors[0].message, /at most 300/);
  assert.deepEqual(parseBulkDishes(""), {groups: [], count: 0, errors: []});
});

test("parseTime accepts 24-hour times and rejects the rest", () => {
  assert.equal(parseTime("07:00"), "07:00");
  assert.equal(parseTime("23:59:00"), "23:59");
  assert.equal(parseTime(""), null);
  assert.equal(parseTime(null), null);
  for (const bad of ["24:00", "7:00", "12:60", "noon", "07-00"]) assert.equal(parseTime(bad), undefined, bad);
});

test("temporary passwords are readable, follow the password rule and differ every time", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const password = temporaryPassword();
    assert.match(password, /^[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}-[a-hjkmnp-z2-9]{4}$/);
    assert.equal(strongEnough(password), true);
    seen.add(password);
  }
  assert.equal(seen.size, 200);
  // A source of only digits or only letters is retried until both appear.
  let calls = 0;
  const fill = bytes => { calls++; return bytes.fill(calls < 3 ? 23 : 0).map((_, i) => calls < 3 ? 23 : i * 7); };
  assert.equal(strongEnough(temporaryPassword(fill)), true);
  assert.deepEqual(["short1", "longenoughpassword", "1234567890", "abcdefghi1", null].map(strongEnough), [false, false, false, true, false]);
});

test("guest groups for marketing: only guests who may be contacted, by orders and dates", () => {
  const now = Date.parse("2026-12-06T12:00:00Z");
  const ago = days => new Date(now - days * 86_400_000).toISOString();
  const guest = {unsubscribed_at: null, consented_at: ago(90), orders: 3, last_order_at: ago(40)};
  assert.equal(inSegment(guest, "all", now), true);
  assert.equal(inSegment(guest, "regulars", now), true);
  assert.equal(inSegment({...guest, orders: 2}, "regulars", now), false);
  assert.equal(inSegment(guest, "lapsed", now), true, "last order 40 days ago");
  assert.equal(inSegment({...guest, last_order_at: ago(5)}, "lapsed", now), false);
  assert.equal(inSegment({...guest, orders: 0, last_order_at: null}, "lapsed", now), false, "never ordered is not lapsed");
  assert.equal(inSegment(guest, "new", now), false);
  assert.equal(inSegment({...guest, consented_at: ago(3)}, "new", now), true);
  assert.equal(inSegment({...guest, unsubscribed_at: ago(1)}, "regulars", now), false, "opted out: in no group");
  assert.equal(inSegment({...guest, unsubscribed_at: ago(1)}, "all", now), true, "but still listed under Everyone");
  assert.equal(segmentFrom("regulars"), "regulars");
  assert.equal(segmentFrom("toString"), "all", "only known groups");
  assert.equal(segmentFrom(undefined), "all");
  assert.deepEqual(Object.keys(GUEST_SEGMENTS), ["all", "regulars", "lapsed", "new"]);
});

test("table codes: a run of names, skipping ones the venue has, within limits", () => {
  assert.deepEqual(tableLabels("Table", 1, 3), {labels: ["Table 1", "Table 2", "Table 3"], skipped: []});
  assert.deepEqual(tableLabels("  Table  ", 1, 3, ["table 2", "Menu"]), {labels: ["Table 1", "Table 3"], skipped: ["Table 2"]}, "case and spaces ignored");
  assert.deepEqual(tableLabels("Room", 101, 102).labels, ["Room 101", "Room 102"]);
  assert.ok("error" in tableLabels("", 1, 2));
  assert.ok("error" in tableLabels("Table", 5, 1), "low to high");
  assert.ok("error" in tableLabels("Table", 1.5, 3));
  assert.ok("error" in tableLabels("Table", 1, MAX_TABLE_CODES + 1), "at most 100 at a time");
  assert.equal(tableLabels("Table", 1, MAX_TABLE_CODES).labels.length, MAX_TABLE_CODES);
});

test("labels sort as people expect", () => {
  assert.deepEqual(["Table 10", "Table 2", "table 1", "Bar"].sort(byLabel), ["Bar", "table 1", "Table 2", "Table 10"]);
});

test("a table's guests against its seats", () => {
  assert.deepEqual(seatsLine(5, 4), {text: "5 guests · 4 seats", over: true});
  assert.deepEqual(seatsLine(4, 4), {text: "4 guests · 4 seats", over: false});
  assert.deepEqual(seatsLine(1, 1), {text: "1 guest · 1 seat", over: false});
  assert.deepEqual(seatsLine(null, 4), {text: "4 seats", over: false});
  assert.deepEqual(seatsLine(3, null), {text: "3 guests", over: false});
  assert.deepEqual(seatsLine(0, undefined), {text: "", over: false}, "nothing known");
  assert.deepEqual(seatsLine(2.5, -1), {text: "", over: false}, "nonsense ignored");
});

test("a bill is named after the first guest who gave a name", () => {
  assert.equal(billName(["", "Anil Kumar", "Meena"], 4), "Anil's bill");
  assert.equal(billName(["  ", null], 12), "Bill #12", "no name: the number of its first order");
  assert.equal(billName(undefined, 3), "Bill #3");
});
