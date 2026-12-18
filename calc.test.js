// Run: node calc.test.js
"use strict";
const assert = require("assert");
const { calc } = require("./calc.js");

const hm = (h, m) => h * 60 + (m || 0);
let n = 0;
function t(name, got, normal, mesai, extra) {
  n++;
  assert.ok(got, name + ": result is null");
  assert.strictEqual(got.normal, normal, name + " normal=" + got.normal);
  assert.strictEqual(got.mesai, mesai, name + " mesai=" + got.mesai);
  assert.strictEqual(got.top, normal + mesai, name + " top");
  if (extra) for (const k of Object.keys(extra)) assert.strictEqual(got[k], extra[k], name + " " + k + "=" + got[k]);
  console.log("ok  " + name);
}

const TUE = "2026-10-27", SAT = "2026-10-31", SUN = "2026-11-01", HOL = "2026-10-29"; // HOL is a Thursday

t("07:45-17:35 Tue", calc(TUE, "07:45", "17:35", "", null), hm(9, 30), 0);
t("07:44-17:30 Tue", calc(TUE, "07:44", "17:30", "", null), hm(9, 30), 16);
t("08:00-17:36 Tue", calc(TUE, "08:00", "17:36", "", null), hm(9, 30), 6);
t("08:00-19:00 Tue", calc(TUE, "08:00", "19:00", "", null), hm(9, 30), hm(1, 30));
t("07:30-17:30 Tue", calc(TUE, "07:30", "17:30", "", null), hm(9, 30), 30);
t("Sat 08:00-13:00", calc(SAT, "08:00", "13:00", "", null), 0, hm(5), { tatilM: 0 });
t("Sun 09:00-14:00", calc(SUN, "09:00", "14:00", "", null), 0, hm(5), { tatilM: hm(5) });
t("Thu holiday mesai 08:00-17:30", calc(HOL, "08:00", "17:30", "Cumhuriyet Bayrami", "mesai"), 0, hm(9, 30), { tatilM: hm(9, 30), belirsiz: false });
t("Thu holiday normal 08:00-19:00", calc(HOL, "08:00", "19:00", "Cumhuriyet Bayrami", "normal"), hm(9, 30), hm(1, 30), { belirsiz: false, tatilM: hm(1, 30) });
t("Thu holiday no choice", calc(HOL, "08:00", "17:30", "Cumhuriyet Bayrami", null), hm(9, 30), 0, { belirsiz: true });
t("20:00-02:00 Tue", calc(TUE, "20:00", "02:00", "", null), 0, hm(6));

// extra edge cases
t("late start 09:00-17:30", calc(TUE, "09:00", "17:30", "", null), hm(8, 30), 0);
t("early end 08:00-16:00", calc(TUE, "08:00", "16:00", "", null), hm(8), 0);
t("07:45 start exact", calc(TUE, "07:45", "17:30", "", null), hm(9, 30), 0);
t("17:35 end exact", calc(TUE, "08:00", "17:35", "", null), hm(9, 30), 0);
t("holiday mesai has no tolerance 07:50-17:30", calc(HOL, "07:50", "17:30", "x", "mesai"), 0, hm(9, 40), { tatilM: hm(9, 40) });
t("holiday no choice applies tolerance 07:50-17:33", calc(HOL, "07:50", "17:33", "x", null), hm(9, 30), 0, { belirsiz: true, tatilM: 0 });
t("Sat has no tolerance 07:50-08:00", calc(SAT, "07:50", "08:00", "", null), 0, 10);
t("Sunday holiday ignores choice", calc("2026-05-24", "08:00", "10:00", "x", "normal"), 0, hm(2), { tatilM: hm(2) });
t("23:00-07:00 crosses midnight", calc(TUE, "23:00", "07:00", "", null), 0, hm(8));
t("HH:MM:SS input", calc(TUE, "08:00:00", "17:30:00", "", null), hm(9, 30), 0);

assert.strictEqual(calc(TUE, "", "17:30", "", null), null);
assert.strictEqual(calc(TUE, "08:00", null, "", null), null);
n += 2;

console.log("\nAll " + n + " checks passed.");
