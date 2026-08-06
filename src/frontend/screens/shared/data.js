/*
 * BridgeOS prototype — shared display helpers + live session cache
 * (Milestone 4: rewired to the real backend in backend/, via shared/api.js).
 *
 * This file used to hold the demo data model itself (mock INSTRUCTORS/
 * HOSTS/BOOKINGS arrays, a sessionStorage bridge to survive navigation).
 * All of that is gone now — the real backend + its Postgres database is the
 * only source of truth, and the httpOnly session cookie (not sessionStorage)
 * is what survives navigation. What's left here is:
 *   - pure, stateless formatting/date helpers every page still needs
 *     (esc, money, fmtDate, fmtHour, date arithmetic) — unchanged from the
 *     original prototype, since these never depended on the mock data.
 *   - Bridge.SESSION: a small in-memory cache of "who is signed in right
 *     now", populated once per page load from GET /auth/me.
 *   - Bridge.ready: a Promise every page awaits before rendering, so the
 *     nav shell and page body never have to guess at auth/region state.
 */
window.Bridge = (function () {
  "use strict";

  var API = window.BridgeAPI;
  var DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  var ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  var LEVEL = { beginner: "Beginners", improver: "Improvers", competitive: "Competitive" };

  // Populated by loadSession() below, before Bridge.ready resolves. `user`
  // is the exact shape GET /auth/me returns (see identity/service.ts's
  // toPublicUser + getUserWithRoles) — null if nobody is signed in.
  var SESSION = { user: null };
  // Populated by loadRegions() below — {code: {name, sym, tz}}, plus
  // REG_FEE/FEE_SEEKER keyed the same way, mirroring the original
  // prototype's shape so money()/region pickers don't need to change.
  var REGIONS = {};
  var REG_FEE = {};
  var FEE_SEEKER = {};

  /* ---------- pure helpers (unchanged from the original prototype) ---------- */
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function money(region, n) {
    var r = REGIONS[region]; if (!r) return String(n);
    var val = region === "IN" ? Math.round(n).toLocaleString("en-IN") : Math.round(n);
    return r.sym.length > 2 ? r.sym + " " + val : r.sym + val;
  }
  function fmtHour(h) {
    var hh = Math.floor(h), mm = Math.round((h - hh) * 60);
    var ap = hh < 12 ? "am" : "pm", h12 = hh % 12; if (h12 === 0) h12 = 12;
    return h12 + (mm ? ":" + String(mm).padStart(2, "0") : "") + ap;
  }
  function fmtDate(iso) {
    if (!iso) return "";
    var d = new Date(iso.slice(0, 10) + "T00:00:00");
    return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
  }
  function isoFromDate(d) {
    var y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, "0"), dd = String(d.getDate()).padStart(2, "0");
    return y + "-" + m + "-" + dd;
  }
  function addDaysISO(iso, days) { var d = new Date(iso + "T00:00:00"); d.setDate(d.getDate() + days); return isoFromDate(d); }
  function todayISO() { return isoFromDate(new Date()); }
  function hue(name) { var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360; return h; }

  // Shared payment-method <select> options — every payment form (fee or
  // booking) offers the same three, matching what a real gateway in India
  // would actually support. Payment itself is simulated for now (see
  // backend/src/modules/payments/paymentProvider.ts) — this only decides
  // what's recorded as `paymentMethod` on the resulting row, not how the
  // "charge" is processed, so any of the three behaves identically today.
  function paymentMethodOptionsHTML() {
    return '<option value="Card">Card</option>' +
      '<option value="UPI">UPI</option>' +
      '<option value="Netbanking">Netbanking</option>';
  }

  function ribbonSVG(ok) {
    var fill = ok ? "var(--good)" : "var(--warn)";
    return '<svg width="16" height="19" viewBox="0 0 20 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<circle cx="10" cy="8" r="7" fill="' + fill + '"/>' +
      '<path d="M5 13 L3 22 L10 18 L17 22 L15 13" fill="' + fill + '"/>' +
      (ok ? '<path d="M6.5 8.2 L9 10.6 L13.5 5.8" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
        : '<circle cx="10" cy="8" r="1.6" fill="#fff"/>') +
      '</svg>';
  }
  function ribbon(x) {
    var ok = x.verificationStatus === "verified" || x.verified;
    var title = ok ? (x.credential ? esc(x.credential) : "Verified") : "Being checked by a person";
    return '<span class="rbadge" title="' + title + '" aria-label="' + (ok ? "Verified" : "In review") + '">' + ribbonSVG(ok) + '</span>';
  }
  function ribbonLegend() {
    return '<div class="legend-row">' +
      '<span class="legend-item">' + ribbonSVG(true) + '<span>Verified &mdash; approved by a BridgeOS admin</span></span>' +
      '<span class="legend-item">' + ribbonSVG(false) + '<span>Being checked &mdash; a person is reviewing their application</span></span>' +
      '</div>';
  }

  function dayOptions(sel) { return ORDER.map(function (d) { return '<option' + (d === sel ? ' selected' : '') + '>' + d + '</option>'; }).join(""); }
  function hourOptions(sel) { var h = ""; for (var i = 6; i <= 22; i++) { h += '<option value="' + i + '"' + (i == sel ? " selected" : "") + '>' + fmtHour(i) + '</option>'; } return h; }

  // Shared email-or-phone signup field: renders a two-way toggle (matches
  // the seg control auth.html already uses) and a getter that reads
  // whichever input is currently selected. Used by every registration page
  // — factored out here after a real bug report: none of them offered
  // phone as a signup option, so someone who later tried to sign in with a
  // phone number had no account to match, and got a confusing error.
  // E.164 formatting (leading +, country code) matches what the backend's
  // signup schema requires (see backend/src/modules/identity/routes.ts).
  function contactFieldHTML(prefix) {
    return '<div class="seg" style="margin-bottom:var(--s3)" id="' + prefix + 'Seg">' +
        '<label><input type="radio" name="' + prefix + 'Method" value="email" checked><span>Email</span></label>' +
        '<label><input type="radio" name="' + prefix + 'Method" value="phone"><span>Phone</span></label>' +
      '</div>' +
      '<label class="field" id="' + prefix + 'EmailField"><span class="lab">Email<span class="req">*</span></span><input id="' + prefix + 'Email" placeholder="you@example.com"></label>' +
      '<label class="field" id="' + prefix + 'PhoneField" style="display:none"><span class="lab">Phone<span class="req">*</span></span><input id="' + prefix + 'Phone" placeholder="+919876543210"><span class="hint">Include the country code, e.g. +91 for India.</span></label>';
  }
  /** Wires the toggle built by contactFieldHTML — call once after inserting its HTML into the DOM. */
  function wireContactField(prefix) {
    document.getElementById(prefix + "Seg").addEventListener("change", function (e) {
      if (e.target.name !== prefix + "Method") return;
      var isPhone = e.target.value === "phone";
      document.getElementById(prefix + "EmailField").style.display = isPhone ? "none" : "";
      document.getElementById(prefix + "PhoneField").style.display = isPhone ? "" : "none";
    });
  }
  /** Reads whichever half of a contactFieldHTML toggle is currently selected, as `{email}` or `{phone}`. */
  function readContactField(prefix) {
    var method = document.querySelector('input[name="' + prefix + 'Method"]:checked').value;
    if (method === "phone") return { phone: document.getElementById(prefix + "Phone").value.trim() };
    return { email: document.getElementById(prefix + "Email").value.trim() };
  }

  function bindCounter(boxId, cntId, max) {
    var b = document.getElementById(boxId), c = document.getElementById(cntId); if (!b || !c) return;
    var upd = function () { c.textContent = b.value.length + " / " + max; c.className = "counter" + (b.value.length >= max ? " over" : ""); };
    b.addEventListener("input", upd); upd();
  }

  // Reusable weekly-slot builder (day/start/end rows) used by both the
  // registration wizards (building a draft schedule before applying) and
  // the availability pickers on the seeker registration flow. `hasFormat`
  // adds a 1:1/group selector per row for instructor drafts.
  function mountScheduler(rowsId, addId, initial, hasFormat, onChange) {
    var draft = initial.map(function (s) { return { day: s.day, start: s.start, end: s.end, fmt: s.fmt || "group", cap: s.cap || (hasFormat && s.fmt === "1to1" ? 1 : 6) }; });
    var rowsEl = document.getElementById(rowsId), addEl = document.getElementById(addId);
    if (!rowsEl) return;
    function sync() {
      rowsEl.innerHTML = draft.map(function (s, i) {
        return '<div class="bldrow">' +
          '<select data-idx="' + i + '" data-f="day">' + dayOptions(s.day) + '</select>' +
          '<select data-idx="' + i + '" data-f="start">' + hourOptions(s.start) + '</select>' +
          '<span class="dim small">to</span>' +
          '<select data-idx="' + i + '" data-f="end">' + hourOptions(s.end) + '</select>' +
          (hasFormat ? '<select data-idx="' + i + '" data-f="fmt"><option value="group"' + (s.fmt === "group" ? " selected" : "") + '>Group</option><option value="1to1"' + (s.fmt === "1to1" ? " selected" : "") + '>1:1</option></select>' : "") +
          '<label class="small dim" style="display:flex; align-items:center; gap:4px">cap <input data-idx="' + i + '" data-f="cap" type="number" min="1" value="' + s.cap + '" style="width:48px"></label>' +
          (draft.length > 1 ? '<button class="rm" data-idx="' + i + '" title="Remove">&times;</button>' : '') + '</div>';
      }).join("");
      onChange(draft.map(function (s) { return { day: s.day, start: s.start, end: s.end, fmt: hasFormat ? s.fmt : undefined, cap: +s.cap, enrolled: 0 }; }));
    }
    rowsEl.addEventListener("change", function (e) {
      var t = e.target.closest("select,input"); if (!t) return;
      var idx = +t.getAttribute("data-idx"), f = t.getAttribute("data-f");
      draft[idx][f] = (f === "day" || f === "fmt") ? t.value : +t.value; sync();
    });
    rowsEl.addEventListener("click", function (e) { var t = e.target.closest(".rm"); if (!t) return; draft.splice(+t.getAttribute("data-idx"), 1); sync(); });
    if (addEl) addEl.addEventListener("click", function () { draft.push({ day: "Thu", start: 18, end: 19, fmt: "group", cap: 6 }); sync(); });
    sync();
  }
  function mountAvailBuilder(rowsId, addId, initial, onChange) {
    var draft = initial.map(function (s) { return { day: s.day, start: s.start, end: s.end }; });
    var rowsEl = document.getElementById(rowsId), addEl = document.getElementById(addId);
    if (!rowsEl) return;
    function sync() {
      rowsEl.innerHTML = draft.map(function (s, i) {
        return '<div class="bldrow">' +
          '<select data-idx="' + i + '" data-f="day">' + dayOptions(s.day) + '</select>' +
          '<select data-idx="' + i + '" data-f="start">' + hourOptions(s.start) + '</select>' +
          '<span class="dim small">to</span>' +
          '<select data-idx="' + i + '" data-f="end">' + hourOptions(s.end) + '</select>' +
          (draft.length > 1 ? '<button class="rm" data-idx="' + i + '" title="Remove">&times;</button>' : '') + '</div>';
      }).join("");
      onChange(draft);
    }
    rowsEl.addEventListener("change", function (e) {
      var t = e.target.closest("select"); if (!t) return;
      var idx = +t.getAttribute("data-idx"), f = t.getAttribute("data-f");
      draft[idx][f] = (f === "day") ? t.value : +t.value; sync();
    });
    rowsEl.addEventListener("click", function (e) { var t = e.target.closest(".rm"); if (!t) return; draft.splice(+t.getAttribute("data-idx"), 1); sync(); });
    if (addEl) addEl.addEventListener("click", function () { draft.push({ day: "Thu", start: 18, end: 19 }); sync(); });
    sync();
  }

  /* ---------- session bootstrap ---------- */
  // Every page's nav (rail links, "switch role") and most page bodies
  // depend on knowing who's signed in and what the region fee table looks
  // like — both fetched once here, in parallel, before Bridge.ready
  // resolves. A page's own <script> always starts with:
  //   Bridge.ready.then(function(){ ... build the page ... });
  function loadSession() {
    return API.me().then(
      function (r) { SESSION.user = r.user; },
      function () { SESSION.user = null; } // 401 (not signed in) is expected, not an error to surface
    );
  }
  function loadRegions() {
    return API.listRegions().then(function (regions) {
      regions.forEach(function (r) {
        REGIONS[r.code] = { name: r.name, sym: r.sym, tz: r.tz };
        r.fees.forEach(function (f) {
          if (f.feeType === "provider") REG_FEE[r.code] = f.amount;
          if (f.feeType === "seeker") FEE_SEEKER[r.code] = f.amount;
        });
      });
    });
  }
  var ready = Promise.all([loadSession(), loadRegions()]);

  function isSignedIn() { return !!SESSION.user; }
  function hasRole(role) { return isSignedIn() && SESSION.user.roles.indexOf(role) >= 0; }
  function isChild() { return isSignedIn() && !!SESSION.user.guardian; }

  /** Every persona (role) this session currently holds, as a nav-ready {key,label,href} list. */
  function myPersonas() {
    if (!isSignedIn()) return [];
    var out = [];
    if (hasRole("learner")) out.push({ key: "learner", label: "Learner", href: "learner-dashboard.html" });
    if (hasRole("instructor")) out.push({ key: "instructor", label: "Instructor", href: "instructor-dashboard.html" });
    if (hasRole("host")) out.push({ key: "host", label: "Partner host", href: "host-dashboard.html" });
    if (hasRole("seeker")) out.push({ key: "seeker", label: "Partner seeker", href: "seeker-dashboard.html" });
    if (hasRole("admin")) out.push({ key: "admin", label: "Admin", href: "admin.html" });
    return out;
  }

  function logout() { return API.logout().then(function () { SESSION.user = null; }); }

  /* ---------- shared left-rail nav, per role (unchanged from the original prototype) ---------- */
  var NAV = {
    visitor: { label: "Visitor", items: [
      ["auth.html", "Log in"],
      ["visitor-home.html", "Home"],
      ["find-instructor.html", "Find an instructor"],
      ["find-partner.html", "Find a partner"],
      ["register.html", "Register"]
    ] },
    learner: { label: "Learner · registered", items: [
      ["learner-dashboard.html", "Home"],
      ["find-instructor.html", "Find an instructor"],
      ["find-partner.html", "Find a partner"]
    ] },
    child: { label: "Child account", items: [
      ["learner-dashboard.html", "Home"],
      ["find-instructor.html", "Find an instructor"]
    ] },
    instructor: { label: "Instructor", items: [
      ["instructor-dashboard.html", "Bookings"],
      ["instructor-profile.html", "My profile"]
    ] },
    seeker: { label: "Seeker · registered", items: [
      ["seeker-dashboard.html", "Home"],
      ["find-partner.html", "Find a partner"]
    ] },
    host: { label: "Host", items: [
      ["host-dashboard.html", "Bookings"],
      ["host-profile.html", "My profile"]
    ] },
    admin: { label: "Admin", items: [
      ["admin.html", "Verification queue"],
      ["admin-regions.html", "Countries & regions"]
    ] }
  };

  /** Shared "something went wrong" renderer — every page's async load uses this on a caught error. */
  function errorPanel(err) {
    var msg = (err && err.message) || "Something went wrong talking to the BridgeOS API.";
    return '<div class="note" style="border-left-color:var(--warn)"><h4>Couldn’t load this page</h4>' +
      '<p class="small" style="margin-top:var(--s2)">' + esc(msg) + ' If the API server isn’t running, see the backend README’s "Run the full stack" section.</p></div>';
  }

  return {
    API: API,
    SESSION: SESSION, REGIONS: REGIONS, REG_FEE: REG_FEE, FEE_SEEKER: FEE_SEEKER,
    DAYS: DAYS, ORDER: ORDER, LEVEL: LEVEL, NAV: NAV,
    ready: ready,
    isSignedIn: isSignedIn, hasRole: hasRole, isChild: isChild, myPersonas: myPersonas, logout: logout,
    esc: esc, money: money, fmtHour: fmtHour, fmtDate: fmtDate, addDaysISO: addDaysISO, todayISO: todayISO, hue: hue,
    ribbon: ribbon, ribbonSVG: ribbonSVG, ribbonLegend: ribbonLegend,
    contactFieldHTML: contactFieldHTML, wireContactField: wireContactField, readContactField: readContactField,
    paymentMethodOptionsHTML: paymentMethodOptionsHTML,
    dayOptions: dayOptions, hourOptions: hourOptions, bindCounter: bindCounter,
    mountAvailBuilder: mountAvailBuilder, mountScheduler: mountScheduler,
    errorPanel: errorPanel,
  };
})();
