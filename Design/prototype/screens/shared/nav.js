/*
 * BridgeOS prototype \u2014 shared page shell: left rail nav, mobile drawer,
 * theme toggle. Every page calls Bridge.initShell("this-file.html") once
 * its own #app/#rail markup exists in the DOM.
 */
(function(){
  "use strict";

  function logoSVG(cls){
    return '<svg class="'+cls+'" width="26" height="20" viewBox="0 0 32 24" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'+
      '<path d="M4 17 V10 A12 12 0 0 1 28 10 V17" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'+
      '<line x1="4" y1="17" x2="4" y2="21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'+
      '<line x1="28" y1="17" x2="28" y2="21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'+
      '<line x1="1" y1="21" x2="31" y2="21" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>'+
    '</svg>';
  }

  function initShell(currentFile, roleOverride){
    var B=window.Bridge;
    var role = roleOverride || (B.SESSION.childId ? "child" : B.SESSION.registered ? (B.SESSION.role || "learner") : "visitor");
    var def = B.NAV[role] || B.NAV.visitor;

    document.body.insertAdjacentHTML("afterbegin",
      '<div id="app">'+
        '<div class="mobile-topbar">'+logoSVG("logo")+'<span class="bname">Bridge<i>OS</i></span>'+
          '<button class="rail-toggle" id="railToggle" aria-expanded="false" aria-controls="rail">Menu</button></div>'+
        '<div id="railScrim"></div>'+
        '<nav id="rail" aria-label="Primary">'+
          '<div class="rail-brand">'+logoSVG("logo")+
            '<div><div class="bname">Bridge<i>OS</i></div></div></div>'+
          '<div class="rail-group"><span class="lab">'+B.esc(def.label)+'</span>'+
            def.items.map(function(it){
              var active = it[0]===currentFile;
              return '<a class="rail-link" href="'+it[0]+'" aria-current="'+(active?"true":"false")+'"><span class="tick"></span>'+B.esc(it[1])+'</a>';
            }).join("")+
          '</div>'+
          '<div class="rail-foot">'+
            '<button class="role-btn" id="themeBtn"><span class="rname">Theme</span><span class="rsub" id="themeLabel">auto</span></button>'+
          '</div>'+
        '</nav>'+
        '<div id="stage"><div class="stage-inner" id="stageInner"></div></div>'+
      '</div>'
    );

    var railEl=document.getElementById("rail"), scrimEl=document.getElementById("railScrim"), toggleEl=document.getElementById("railToggle");
    function openRail(){ railEl.classList.add("rail-open"); scrimEl.classList.add("on"); toggleEl.setAttribute("aria-expanded","true"); }
    function closeRail(){ railEl.classList.remove("rail-open"); scrimEl.classList.remove("on"); toggleEl.setAttribute("aria-expanded","false"); }
    toggleEl.addEventListener("click", function(){ railEl.classList.contains("rail-open") ? closeRail() : openRail(); });
    scrimEl.addEventListener("click", closeRail);
    railEl.addEventListener("click", function(e){ if(e.target.closest(".rail-link")) closeRail(); });

    var tOrder=["auto","light","dark"], ti=0;
    document.getElementById("themeBtn").addEventListener("click", function(){
      ti=(ti+1)%3; var m=tOrder[ti];
      if(m==="auto") document.documentElement.removeAttribute("data-theme"); else document.documentElement.setAttribute("data-theme",m);
      document.getElementById("themeLabel").textContent=m;
    });
  }

  window.Bridge = window.Bridge || {};
  window.Bridge.initShell = initShell;
})();
