/* calc.js - single source of truth for the overtime calculation.
   Works as a browser global (window.MesaiCalc) and in node (module.exports).
   Dependency-free. All values are minutes unless noted.

   Rules
   - Normal hours Mon-Fri 08:00-17:30.
   - Tolerance (Mon-Fri, and a weekday public holiday with choice 'normal' or no choice):
       start 07:45-08:00 inclusive counts as 08:00; start before 07:45 -> overtime from the actual start.
       end   17:30-17:35 inclusive counts as 17:30; end after 17:35   -> overtime until the actual end.
   - End <= start means the shift passes midnight (+24h).
   - Saturday / Sunday: whole span is overtime, no tolerance.
   - Weekday public holiday: choice 'mesai' -> whole span overtime, no tolerance;
       choice 'normal' -> like a normal day; no choice -> counted as a normal day and belirsiz = true.
   - tatilM = part of overtime paid at 100% (all Sunday overtime, all overtime on a public holiday).
   - Leave (izin, 6th argument true): whole day off, all zeros, belirsiz = false, izin = true; times and holiday are ignored.
   - top = counted span (after tolerance snapping). No lunch deduction. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MesaiCalc = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var DAY_START = 8 * 60, DAY_END = 17 * 60 + 30;
  var START_TOL = 7 * 60 + 45, END_TOL = 17 * 60 + 35;

  // "HH:MM" or "HH:MM:SS" -> minutes, or null when empty/invalid
  function toMin(t) {
    if (t === null || t === undefined || t === "") return null;
    var m = /^(\d{1,2}):(\d{2})/.exec(String(t));
    if (!m) return null;
    var h = +m[1], k = +m[2];
    if (h > 23 || k > 59) return null;
    return h * 60 + k;
  }

  // Day of week (0 = Sunday) from "YYYY-MM-DD" without timezone effects
  function dayOfWeek(iso) {
    var p = String(iso).split("-");
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2])).getUTCDay();
  }

  function calc(date, start, end, holidayName, holidayChoice, leave) {
    if (leave) return { top: 0, normal: 0, mesai: 0, tatilM: 0, belirsiz: false, izin: true };
    var a = toMin(start), b = toMin(end);
    if (a === null || b === null) return null;
    if (b <= a) b += 1440;
    var dow = dayOfWeek(date);
    var weekday = dow >= 1 && dow <= 5;
    var hol = !!holidayName;
    var normal = 0, mesai = 0, tatilM = 0, belirsiz = false, top;

    if (!weekday) {
      top = b - a; mesai = top;
      tatilM = (dow === 0 || hol) ? top : 0;
    } else if (hol && holidayChoice === "mesai") {
      top = b - a; mesai = top; tatilM = top;
    } else {
      var a2 = a, b2 = b;
      if (a >= START_TOL && a <= DAY_START && b > DAY_START) a2 = DAY_START;
      if (b >= DAY_END && b <= END_TOL) b2 = DAY_END;
      if (b2 <= a2) { a2 = a; b2 = b; }
      top = b2 - a2;
      normal = Math.max(0, Math.min(b2, DAY_END) - Math.max(a2, DAY_START));
      mesai = top - normal;
      if (hol) {
        tatilM = mesai;
        if (!holidayChoice) belirsiz = true;
      }
    }
    return { top: top, normal: normal, mesai: mesai, tatilM: tatilM, belirsiz: belirsiz };
  }

  return { calc: calc, dayOfWeek: dayOfWeek, toMin: toMin };
});
