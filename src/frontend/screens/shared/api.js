/*
 * BridgeOS frontend — real backend API client (Milestone 4).
 *
 * Every function here does exactly one fetch() against the real Express/
 * Prisma backend built in backend/ and returns a Promise resolving to the
 * parsed JSON body, or rejecting with an Error whose .status and .body are
 * set from the response (so a caller can branch on e.g. 409 vs 401 without
 * re-parsing anything). Session identity travels as an httpOnly cookie
 * (`credentials:"include"` on every call) — this file never touches a
 * token or password after the initial signup/login call hands off to that
 * cookie.
 *
 * BASE_URL: the backend listens on a different origin/port than the static
 * file server serving these prototype pages (see README's "Run the full
 * stack" section) — CORS_ORIGINS on the backend must include whatever
 * origin actually serves this file for the credentialed fetch below to work.
 */
window.BridgeAPI = (function () {
  "use strict";

  // Auto-detected: same host as this page, backend's default port (4000).
  // Overridable via <meta name="bridgeos-api-base" content="https://...">
  // for a deployment where the API lives on a different host entirely.
  var metaBase = document.querySelector('meta[name="bridgeos-api-base"]');
  var BASE_URL = metaBase ? metaBase.content : location.protocol + "//" + location.hostname + ":4000";

  /** Thrown by request() for any non-2xx response; carries the parsed error body. */
  function ApiError(status, body) {
    this.name = "ApiError";
    this.status = status;
    this.body = body;
    this.message = (body && body.error) || "Request failed (" + status + ")";
  }
  ApiError.prototype = Object.create(Error.prototype);

  function request(method, path, body) {
    var opts = {
      method: method,
      credentials: "include", // send/receive the session cookie
      headers: body ? { "Content-Type": "application/json" } : {},
      body: body ? JSON.stringify(body) : undefined,
    };
    return fetch(BASE_URL + path, opts).then(function (res) {
      if (res.status === 204) return null; // no-content responses (logout, attendance mark)
      return res.json().catch(function () { return null; }).then(function (json) {
        if (!res.ok) throw new ApiError(res.status, json);
        return json;
      });
    });
  }

  var get = function (path) { return request("GET", path); };
  var post = function (path, body) { return request("POST", path, body || {}); };
  var patch = function (path, body) { return request("PATCH", path, body || {}); };

  return {
    ApiError: ApiError,
    BASE_URL: BASE_URL,

    /* ---------- identity (backend/src/modules/identity) ---------- */
    signup: function (input) { return post("/auth/signup", input); },
    login: function (identifier, password) { return post("/auth/login", { identifier: identifier, password: password }); },
    logout: function () { return post("/auth/logout"); },
    me: function () { return get("/auth/me"); },
    requestLoginCode: function (identifier) { return post("/auth/login/request-code", { identifier: identifier }); },
    verifyLoginCode: function (identifier, code) { return post("/auth/login/verify-code", { identifier: identifier, code: code }); },
    forgotPassword: function (identifier) { return post("/auth/password/forgot", { identifier: identifier }); },
    resetPassword: function (identifier, code, newPassword) {
      return post("/auth/password/reset", { identifier: identifier, code: code, newPassword: newPassword });
    },
    verify: function (token) { return get("/auth/verify?token=" + encodeURIComponent(token)); },
    createChild: function (name, relationship) { return post("/auth/children", { name: name, relationship: relationship }); },

    /* ---------- marketplace (backend/src/modules/marketplace) ---------- */
    listRegions: function () { return get("/regions").then(function (r) { return r.regions; }); },
    listInstructors: function () { return get("/instructors").then(function (r) { return r.instructors; }); },
    getInstructor: function (userId) { return get("/instructors/" + userId).then(function (r) { return r.instructor; }); },
    applyAsInstructor: function (draft) { return post("/instructors/apply", draft); },
    myInstructorStatus: function () { return get("/instructors/me/status").then(function (r) { return r.status; }); },

    listHosts: function () { return get("/hosts").then(function (r) { return r.hosts; }); },
    getHost: function (userId) { return get("/hosts/" + userId).then(function (r) { return r.host; }); },
    applyAsHost: function (draft) { return post("/hosts/apply", draft); },
    myHostStatus: function () { return get("/hosts/me/status").then(function (r) { return r.status; }); },

    /* ---------- booking (backend/src/modules/booking) ---------- */
    bookInstructor: function (instructorId, input) { return post("/instructors/" + instructorId + "/bookings", input).then(function (r) { return r.booking; }); },
    instructorOccurrences: function () { return get("/instructors/me/occurrences").then(function (r) { return r.occurrences; }); },
    learnerSessions: function () { return get("/learners/me/sessions").then(function (r) { return r.sessions; }); },
    markAttendance: function (bookingId, slotIndex, date, present) {
      return post("/instructors/me/attendance", { bookingId: bookingId, slotIndex: slotIndex, date: date, present: present });
    },
    bookHost: function (hostId, input) { return post("/hosts/" + hostId + "/bookings", input).then(function (r) { return r.booking; }); },
    hostOccurrences: function () { return get("/hosts/me/occurrences").then(function (r) { return r.occurrences; }); },
    seekerBookings: function () { return get("/seekers/me/bookings").then(function (r) { return r.bookings; }); },

    /* ---------- video (backend/src/modules/video) ---------- */
    joinClass: function (instructorId, slotIndex, date) {
      return get("/instructors/" + instructorId + "/occurrences/" + slotIndex + "/" + date + "/join");
    },

    /* ---------- payments (backend/src/modules/payments) — simulated, see that module's header comment ---------- */
    payRegistrationFee: function (amount, region) { return post("/payments/registration-fee", { amount: amount, region: region }).then(function (r) { return r.payment; }); },
    myPayments: function () { return get("/payments/me").then(function (r) { return r.payments; }); },
    instructorEarnings: function () { return get("/instructors/me/earnings").then(function (r) { return r.earnings; }); },
    hostEarnings: function () { return get("/hosts/me/earnings").then(function (r) { return r.earnings; }); },

    /* ---------- admin (backend/src/modules/admin) ---------- */
    pendingApplications: function () { return get("/admin/verifications").then(function (r) { return r.applications; }); },
    approveApplication: function (id) { return post("/admin/verifications/" + id + "/approve").then(function (r) { return r.application; }); },
    rejectApplication: function (id, reason) { return post("/admin/verifications/" + id + "/reject", { reason: reason }).then(function (r) { return r.application; }); },
    adminListRegions: function () { return get("/admin/regions").then(function (r) { return r.regions; }); },
    createRegion: function (input) { return post("/admin/regions", input).then(function (r) { return r.region; }); },
    updateFees: function (code, providerFee, seekerFee) { return patch("/admin/regions/" + code + "/fees", { providerFee: providerFee, seekerFee: seekerFee }); },
  };
})();
