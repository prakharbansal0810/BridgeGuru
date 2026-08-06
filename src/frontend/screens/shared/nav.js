/*
 * BridgeOS prototype — shared page shell: left rail nav, mobile drawer,
 * theme toggle. Every page calls Bridge.initShell("this-file.html") once
 * Bridge.ready has resolved (so real signed-in state is known) and its own
 * #app/#rail markup exists in the DOM.
 *
 * Milestone 4 change from the original: role is now derived from the real
 * signed-in user's roles (Bridge.SESSION.user), not a mock SESSION.role/
 * instructorId/hostId flag set — see data.js's isChild/hasRole/myPersonas.
 */
(function () {
  "use strict";

  function logoSVG(cls) {
    return '<svg class="' + cls + '" width="26" height="20" viewBox="0 0 32 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">' +
      '<path d="M4 17 V10 A12 12 0 0 1 28 10 V17" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
      '<line x1="4" y1="17" x2="4" y2="21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
      '<line x1="28" y1="17" x2="28" y2="21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
      '<line x1="1" y1="21" x2="31" y2="21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>' +
      '</svg>';
  }

  // Which nav table (B.NAV[key]) best represents a signed-in user's primary
  // persona. A session can hold several roles at once (see myPersonas) —
  // this just picks which one drives the *main* rail; the others show up
  // in the "Switch role" group below.
  function primaryRole(B) {
    if (B.isChild()) return "child";
    if (B.hasRole("learner")) return "learner";
    if (B.hasRole("seeker")) return "seeker";
    if (B.hasRole("instructor")) return "instructor";
    if (B.hasRole("host")) return "host";
    if (B.hasRole("admin")) return "admin";
    return "visitor";
  }

  function initShell(currentFile, roleOverride) {
    var B = window.Bridge;
    var role = roleOverride || primaryRole(B);
    var def = B.NAV[role] || B.NAV.visitor;
    var signedIn = B.isSignedIn();

    var personas = signedIn ? B.myPersonas() : [];
    var others = personas.filter(function (p) { return p.key !== role; });
    var switchHTML = others.length ? (
      '<div class="rail-group"><span class="lab">Switch role</span>' +
        others.map(function (p) {
          return '<a class="rail-link" href="' + p.href + '"><span class="tick"></span>' + B.esc(p.label) + '</a>';
        }).join("") +
      '</div>'
    ) : "";

    var addLinks = [];
    if (signedIn && role !== "child") {
      if (!B.hasRole("instructor")) addLinks.push(["register-instructor.html", "+ Become an instructor"]);
      if (!B.hasRole("host")) addLinks.push(["register-host.html", "+ Become a partner host"]);
    }
    var addHTML = addLinks.length ? (
      '<div class="rail-group"><span class="lab">Add a role</span>' +
        addLinks.map(function (l) { return '<a class="rail-link" href="' + l[0] + '"><span class="tick"></span>' + B.esc(l[1]) + '</a>'; }).join("") +
      '</div>'
    ) : "";

    document.body.insertAdjacentHTML("afterbegin",
      '<div id="app">' +
        '<div class="mobile-topbar">' + logoSVG("logo") + '<span class="bname">Bridge<i>OS</i></span>' +
          '<button class="rail-toggle" id="railToggle" aria-expanded="false" aria-controls="rail">Menu</button></div>' +
        '<div id="railScrim"></div>' +
        '<nav id="rail" aria-label="Primary">' +
          '<div class="rail-brand">' + logoSVG("logo") +
            '<div><div class="bname">Bridge<i>OS</i></div></div></div>' +
          '<div class="rail-group"><span class="lab">' + B.esc(def.label) + '</span>' +
            def.items.map(function (it) {
              var active = it[0] === currentFile;
              return '<a class="rail-link" href="' + it[0] + '" aria-current="' + (active ? "true" : "false") + '"><span class="tick"></span>' + B.esc(it[1]) + '</a>';
            }).join("") +
          '</div>' +
          switchHTML + addHTML +
          '<div class="rail-foot">' +
            '<button class="role-btn" id="themeBtn"><span class="rname">Theme</span><span class="rsub" id="themeLabel">auto</span></button>' +
            (signedIn ? '<button class="role-btn" id="logoutBtn"><span class="rname">Log out</span></button>' : '') +
          '</div>' +
        '</nav>' +
        '<div id="stage"><div class="stage-inner" id="stageInner"></div></div>' +
      '</div>'
    );

    var railEl = document.getElementById("rail"), scrimEl = document.getElementById("railScrim"), toggleEl = document.getElementById("railToggle");
    function openRail() { railEl.classList.add("rail-open"); scrimEl.classList.add("on"); toggleEl.setAttribute("aria-expanded", "true"); }
    function closeRail() { railEl.classList.remove("rail-open"); scrimEl.classList.remove("on"); toggleEl.setAttribute("aria-expanded", "false"); }
    toggleEl.addEventListener("click", function () { railEl.classList.contains("rail-open") ? closeRail() : openRail(); });
    scrimEl.addEventListener("click", closeRail);
    railEl.addEventListener("click", function (e) { if (e.target.closest(".rail-link")) closeRail(); });

    var tOrder = ["auto", "light", "dark"], ti = 0;
    document.getElementById("themeBtn").addEventListener("click", function () {
      ti = (ti + 1) % 3; var m = tOrder[ti];
      if (m === "auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme", m);
      document.getElementById("themeLabel").textContent = m;
    });
    var logoutBtn = document.getElementById("logoutBtn");
    if (logoutBtn) logoutBtn.addEventListener("click", function () { B.logout().then(function () { window.location.href = "auth.html"; }); });
  }

  window.Bridge = window.Bridge || {};
  window.Bridge.initShell = initShell;
})();
