/*
 * BridgeOS prototype \u2014 shared data + business logic.
 * Loaded by every page. Holds the demo data model, pure helper functions,
 * and a sessionStorage bridge so state survives navigation between pages
 * (this pilot covers the learner journey only: auth -> register -> find
 * an instructor -> learner dashboard).
 */
window.Bridge = (function(){
  "use strict";

  var STORE_KEY = "bridgeos_demo_v1";

  var SESSION = { registered:false, region:null, format:null, weeklySlots:[], preferredStart:null, partnerMode:null, partnerSlots:[] };
  var DAYS=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  var ORDER=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  var REGIONS = {
    IN:{name:"India",       sym:"\u20b9",   tz:5.5},
    SG:{name:"Singapore",   sym:"S$",  tz:8},
    GB:{name:"UK & Europe", sym:"\u00a3",   tz:0},
    US:{name:"US & rest",   sym:"US$", tz:-5},
    AU:{name:"Australia",   sym:"A$",  tz:11},
    AE:{name:"UAE",         sym:"AED", tz:4}
  };
  var REG_FEE = {IN:500, SG:13, GB:8, US:11, AU:14, AE:38};
  var FEE_SEEKER = {IN:250, SG:7, GB:4, US:6, AU:7, AE:19};
  var COMMISSION = 0.10;

  var INSTRUCTORS = [
    {id:"arun", name:"Arun Padhye", init:"AP", city:"Pune", tz:"IST", langs:"English, Marathi",
     levels:["beginner"], cred:"BFI 640 master points", verified:true, isNew:true, alsoPartner:false,
     taught:6, finished:5, playing:3, years:9, holidays:[], scheduleFrom:"2026-08-15", scheduleTo:"2027-02-15",
     slots:[{day:"Mon",start:19,end:21,fmt:"group",cap:6,enrolled:4},{day:"Wed",start:19,end:21,fmt:"group",cap:6,enrolled:3},
            {day:"Fri",start:19,end:20,fmt:"1to1",cap:1,enrolled:0},{day:"Sun",start:10,end:12,fmt:"group",cap:6,enrolled:5}],
     rates:[{region:"IN",one:900,grp:450},{region:"SG",one:24,grp:12},{region:"GB",one:16,grp:8},{region:"US",one:20,grp:10}],
     bio:"I teach the way I wish I had been taught: slowly at the start, then all at once. Two of my six learners had never held a hand of cards before they started."},
    {id:"david", name:"David Okonkwo", init:"DO", city:"London", tz:"GMT", langs:"English",
     levels:["beginner","improver"], cred:"EBU 2,100 master points", verified:true, isNew:false, alsoPartner:false,
     taught:54, finished:47, playing:29, years:22, holidays:[], scheduleFrom:"2026-07-01", scheduleTo:"2027-07-01",
     slots:[{day:"Mon",start:14,end:15,fmt:"1to1",cap:1,enrolled:1},{day:"Wed",start:14,end:15,fmt:"1to1",cap:1,enrolled:0},
            {day:"Fri",start:14,end:15,fmt:"1to1",cap:1,enrolled:0}],
     rates:[{region:"IN",one:1400,grp:0},{region:"SG",one:34,grp:0},{region:"GB",one:28,grp:0},{region:"US",one:36,grp:0}],
     bio:"Twenty years of club teaching and a low tolerance for jargon. I take Indian learners in their evening, which is my afternoon."},
    {id:"farida", name:"Farida Contractor", init:"FC", city:"Mumbai", tz:"IST", langs:"English, Gujarati, Hindi",
     levels:["beginner"], cred:"BFI 810 master points", verified:true, isNew:false, alsoPartner:false,
     taught:71, finished:64, playing:38, years:17, holidays:[{label:"Diwali break",from:"2026-11-08",to:"2026-11-10"}],
     scheduleFrom:"2026-06-01", scheduleTo:"2027-06-01",
     slots:[{day:"Mon",start:16,end:18,fmt:"group",cap:8,enrolled:6},{day:"Tue",start:16,end:18,fmt:"group",cap:8,enrolled:8},
            {day:"Wed",start:16,end:18,fmt:"group",cap:8,enrolled:5},{day:"Thu",start:16,end:18,fmt:"group",cap:8,enrolled:7},
            {day:"Sat",start:10,end:12,fmt:"group",cap:8,enrolled:8},{day:"Sun",start:10,end:12,fmt:"group",cap:8,enrolled:4}],
     rates:[{region:"IN",one:0,grp:550},{region:"SG",one:0,grp:14},{region:"GB",one:0,grp:9},{region:"US",one:0,grp:12}],
     bio:"I only teach children, every day of the working week, and only in small groups. A twelve-year-old learns Bridge from other twelve-year-olds far faster than from me."},
    {id:"meera", name:"Meera Subramanian", init:"MS", city:"Chennai", tz:"IST", langs:"English, Tamil",
     levels:["beginner","improver"], cred:"BFI 1,480 master points", verified:true, isNew:false, alsoPartner:false,
     taught:38, finished:33, playing:21, years:14, holidays:[{label:"Diwali break",from:"2026-11-08",to:"2026-11-10"}],
     scheduleFrom:"2026-08-01", scheduleTo:"2027-02-01",
     slots:[{day:"Mon",start:18,end:20,fmt:"group",cap:8,enrolled:6},{day:"Tue",start:18,end:20,fmt:"group",cap:8,enrolled:6},
            {day:"Wed",start:10,end:11,fmt:"1to1",cap:1,enrolled:1},{day:"Thu",start:18,end:20,fmt:"group",cap:8,enrolled:6},
            {day:"Fri",start:10,end:11,fmt:"1to1",cap:1,enrolled:0},{day:"Sat",start:10,end:13,fmt:"group",cap:4,enrolled:2},
            {day:"Sun",start:16,end:17,fmt:"1to1",cap:1,enrolled:0}],
     rates:[{region:"IN",one:1200,grp:600},{region:"SG",one:30,grp:15},{region:"GB",one:20,grp:10},{region:"US",one:26,grp:13},
            {region:"AU",one:34,grp:17},{region:"AE",one:92,grp:46}],
     bio:"Bridge is my full-time work \u2014 I teach most days. I start people on real hands in the first session, not on theory. Two of my learners now teach beginners themselves."},
    {id:"rukmini", name:"Rukmini Menon", init:"RM", city:"Bengaluru", tz:"IST", langs:"English, Malayalam",
     levels:["improver","competitive"], cred:"ACBL 1,240 master points", verified:true, isNew:false, alsoPartner:true,
     taught:29, finished:27, playing:24, years:26, holidays:[], scheduleFrom:"2026-05-01", scheduleTo:"2027-05-01",
     slots:[{day:"Fri",start:19,end:21,fmt:"1to1",cap:1,enrolled:1},{day:"Sat",start:15,end:17,fmt:"1to1",cap:1,enrolled:1}],
     rates:[{region:"IN",one:2000,grp:0},{region:"SG",one:48,grp:0},{region:"GB",one:32,grp:0},{region:"US",one:42,grp:0}],
     bio:"I work with pairs who already play and want to stop losing the same board twice. Three of my pairs have placed at BFI regionals."},
    {id:"sandeep", name:"Sandeep Kulkarni", init:"SK", city:"Mumbai", tz:"IST", langs:"English, Marathi, Hindi",
     levels:["beginner","improver"], cred:"", verified:false, isNew:true, alsoPartner:false,
     taught:0, finished:0, playing:0, years:11, holidays:[], scheduleFrom:"2026-09-01", scheduleTo:"2026-10-01",
     slots:[{day:"Tue",start:19,end:21,fmt:"group",cap:4,enrolled:0},{day:"Sat",start:10,end:12,fmt:"1to1",cap:1,enrolled:0}],
     rates:[{region:"IN",one:1200,grp:600}],
     bio:"I have run the Tuesday beginners evening at my club for six years and taught roughly forty people there. Currently being checked by a person here."}
  ];

  var TERMS=[{months:1,label:"1 month",disc:0},{months:2,label:"2 months",disc:0.05},{months:3,label:"3 months",disc:0.10}];
  var WEEKS_PER_MONTH=4;

  var BOOKINGS = [
    {id:1, who:"Thomas", age:"41", region:"GB", instr:"meera", fmtCode:"1to1", fmt:"One-to-one",
     perWeek:1, term:1, total:80, paymentMethod:"Card", autoRenew:false, bookedAt:"3 days ago"}
  ];

  var LEVEL={beginner:"Beginners",improver:"Improvers",competitive:"Competitive"};

  /* ---------- sessionStorage bridge: lets state survive navigating between pages ---------- */
  function saveState(){
    try{
      sessionStorage.setItem(STORE_KEY, JSON.stringify({SESSION:SESSION, INSTRUCTORS:INSTRUCTORS, BOOKINGS:BOOKINGS}));
    }catch(e){}
  }
  function loadState(){
    try{
      var raw=sessionStorage.getItem(STORE_KEY); if(!raw) return;
      var saved=JSON.parse(raw);
      if(saved.SESSION) for(var k in saved.SESSION) SESSION[k]=saved.SESSION[k];
      if(saved.INSTRUCTORS){ INSTRUCTORS.length=0; Array.prototype.push.apply(INSTRUCTORS, saved.INSTRUCTORS); }
      if(saved.BOOKINGS){ BOOKINGS.length=0; Array.prototype.push.apply(BOOKINGS, saved.BOOKINGS); }
    }catch(e){}
  }
  loadState();

  /* ---------- pure helpers ---------- */
  function esc(s){return String(s).replace(/[&<>"]/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c];});}
  function money(region,n){
    var r=REGIONS[region], val = region==="IN" ? Math.round(n).toLocaleString("en-IN") : Math.round(n);
    return r.sym.length>2 ? r.sym+" "+val : r.sym+val;
  }
  function shiftDay(day,delta){ return DAYS[(DAYS.indexOf(day)+delta+700)%7]; }
  function fmtHour(h){
    var hh=Math.floor(h), mm=Math.round((h-hh)*60);
    var ap = hh<12 ? "am":"pm", h12=hh%12; if(h12===0) h12=12;
    return h12+(mm?":"+String(mm).padStart(2,"0"):"")+ap;
  }
  function fmtDate(iso){
    if(!iso) return "";
    var d=new Date(iso+"T00:00:00");
    return d.toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"});
  }
  function addMonthsISO(iso,months){
    var d=new Date(iso+"T00:00:00");
    d.setMonth(d.getMonth()+months);
    return d.toISOString().slice(0,10);
  }
  function convertSlot(slot,delta){
    var dur=slot.end-slot.start, startTotal=slot.start+delta;
    var dayShift=Math.floor(startTotal/24), startHour=startTotal-dayShift*24, endHour=startHour+dur;
    var nextDay=false; if(endHour>=24){ endHour-=24; nextDay=true; }
    return { day:shiftDay(slot.day,dayShift), start:startHour, end:endHour, nextDay:nextDay, cap:slot.cap, enrolled:slot.enrolled, fmt:slot.fmt };
  }
  function overlaps(aS,aE,bS,bE){ return aS<bE && bS<aE; }
  function isUnusualHour(h){ return h<7 || h>=22; }
  function instrTzOf(x){ return {IST:5.5, GMT:0, SGT:8, EST:-5, AEDT:11, GST:4}[x.tz]; }
  function deltaFor(x){ var it=instrTzOf(x); return (SESSION.region ? REGIONS[SESSION.region].tz : it) - it; }
  function formatSlots(x){ return SESSION.format ? x.slots.filter(function(s){ return s.fmt===SESSION.format; }) : x.slots; }
  function rateFor(x,region){ var m=x.rates.filter(function(r){return r.region===region;}); return m.length?m[0]:null; }
  function coversDate(x,iso){ if(!x.scheduleFrom||!x.scheduleTo||!iso) return true; return iso>=x.scheduleFrom && iso<=x.scheduleTo; }
  function hue(name){ var h=0; for(var i=0;i<name.length;i++) h=(h*31+name.charCodeAt(i))%360; return h; }
  function fmtName(f){ return f==="group" ? "small group" : "one-to-one"; }

  function fitInfo(x){
    var delta=deltaFor(x);
    var converted = formatSlots(x).map(function(s){ return convertSlot(s,delta); });
    var matched = SESSION.weeklySlots.length ? converted.filter(function(c){
      return SESSION.weeklySlots.some(function(w){ return w.day===c.day && overlaps(c.start,c.end,w.start,w.end); }); }) : [];
    var totalVacancy = converted.reduce(function(a,c){ return a+Math.max(0,c.cap-c.enrolled); },0);
    var matchVacancy = matched.reduce(function(a,c){ return a+Math.max(0,c.cap-c.enrolled); },0);
    return { converted:converted, matched:matched, totalVacancy:totalVacancy, matchVacancy:matchVacancy, offersFormat:formatSlots(x).length>0 };
  }
  function primaryRate(x){
    if(!SESSION.registered || !SESSION.region || !SESSION.format) return null;
    var r=rateFor(x,SESSION.region); if(!r) return null;
    var amt = SESSION.format==="group" ? r.grp : r.one;
    if(!amt) return null;
    return { amount:amt };
  }

  function ribbon(x){
    var ok=x.verified;
    var fill = ok ? "var(--good)" : "var(--warn)";
    var title = ok ? (x.cred?esc(x.cred):"Verified") : "Being checked by a person";
    return '<span class="rbadge" title="'+title+'" aria-label="'+(ok?"Verified":"In review")+'">'+
      '<svg width="16" height="19" viewBox="0 0 20 24" xmlns="http://www.w3.org/2000/svg">'+
        '<circle cx="10" cy="8" r="7" fill="'+fill+'"/>'+
        '<path d="M5 13 L3 22 L10 18 L17 22 L15 13" fill="'+fill+'"/>'+
        (ok?'<path d="M6.5 8.2 L9 10.6 L13.5 5.8" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
            :'<circle cx="10" cy="8" r="1.6" fill="#fff"/>')+
      '</svg></span>';
  }
  function priceHTML(x){
    if(!SESSION.registered) return '<span class="cta">Register to see rate</span>';
    if(!SESSION.format) return '<span class="cta">Choose 1:1 or group</span>';
    var pr=primaryRate(x);
    if(!pr) return '<span class="cta">Not offered here</span>';
    return '<span class="amt">'+money(SESSION.region,pr.amount)+'</span><span class="unit">/hr</span>';
  }
  function fitHTML(x){
    if(!SESSION.registered || !SESSION.format) return '<span class="pc-fit"></span>';
    var fi=fitInfo(x);
    if(!fi.offersFormat) return '<span class="pc-fit nomatch">Doesn\u2019t teach '+fmtName(SESSION.format)+'</span>';
    if(SESSION.weeklySlots.length && fi.matched.length){
      var m=fi.matched[0];
      return '<span class="pc-fit match"><span class="fchk">&#10003;</span>'+
        fmtHour(m.start)+' '+m.day+(fi.matched.length>1?' +'+(fi.matched.length-1):'')+' &middot; '+fi.matchVacancy+' left</span>';
    }
    return '<span class="pc-fit nomatch">'+fi.totalVacancy+' seat'+(fi.totalVacancy!==1?'s':'')+' this week</span>';
  }
  function vacancyClass(x){
    if(SESSION.format){ var fi=fitInfo(x); if(!fi.offersFormat) return "unavailable"; if(fi.totalVacancy<=0) return ""; return fi.totalVacancy<=2?"limited":"open"; }
    return "";
  }
  function card(x, clickable){
    var tag = clickable===false ? "div" : "button";
    return "<"+tag+' class="pcard '+vacancyClass(x)+'"'+(clickable===false?"":' data-instructor="'+x.id+'"')+">"+
      '<div class="pc-top"><div class="avatar" style="background:hsl('+hue(x.name)+',58%,88%); color:hsl('+hue(x.name)+',60%,28%)">'+x.init+'</div>'+
        '<div class="pc-id"><div class="nrow"><h3>'+esc(x.name)+'</h3>'+ribbon(x)+
          (x.alsoPartner?'<span class="pbadge" title="Also lists as a partner for events">&#9824;</span>':'')+
          (x.isNew?'<span class="newpill">New</span>':'')+
        '</div><div class="where">'+esc(x.city)+' \u00b7 '+esc(x.langs)+'</div></div></div>'+
      '<div class="pc-bio">'+esc(x.bio)+'</div>'+
      '<div class="pc-stats">'+(x.taught
        ? '<b>'+x.taught+'</b> taught \u00b7 <b>'+x.finished+'</b> finished \u00b7 <b>'+x.playing+'</b> still playing'
        : 'No teaching record here yet')+'</div>'+
      '<div class="pc-foot">'+fitHTML(x)+'<div class="pc-price">'+priceHTML(x)+'</div></div>'+
    "</"+tag+">";
  }
  function holidayBanner(x){
    if(!x.holidays || !x.holidays.length) return "";
    return x.holidays.map(function(h){
      return '<div class="note note-k" style="margin-bottom:var(--s3)"><b>'+esc(h.label)+'</b> \u2014 no classes '+fmtDate(h.from)+
        (h.to && h.to!==h.from ? ' to '+fmtDate(h.to) : '')+'.</div>';
    }).join("");
  }
  function scheduleValidBanner(x){
    if(!x.scheduleFrom) return "";
    var covers = SESSION.preferredStart ? coversDate(x, SESSION.preferredStart) : true;
    return '<p class="small dim" style="margin-bottom:var(--s3)">Published '+fmtDate(x.scheduleFrom)+' \u2013 '+fmtDate(x.scheduleTo)+'.'+
      (SESSION.preferredStart && !covers ? ' <span style="color:var(--warn); font-weight:600">Your preferred start ('+fmtDate(SESSION.preferredStart)+') falls outside this window.</span>' : "")+'</p>';
  }
  function weekCalendar(x){
    var fi=fitInfo(x);
    if(SESSION.format && !fi.offersFormat) return '<p class="small muted">Doesn\u2019t currently teach '+fmtName(SESSION.format)+' classes.</p>';
    var byDay={}; ORDER.forEach(function(d){byDay[d]=[];});
    fi.converted.forEach(function(c){ byDay[c.day].push(c); });
    var rows = ORDER.filter(function(d){return byDay[d].length;}).map(function(d){
      var chips = byDay[d].sort(function(a,b){return a.start-b.start;}).map(function(c){
        var vac=Math.max(0,c.cap-c.enrolled);
        var fits = SESSION.weeklySlots.some(function(w){ return w.day===c.day && overlaps(c.start,c.end,w.start,w.end); });
        return '<span class="slot'+(fits?' fit':'')+'">'+fmtHour(c.start)+'&ndash;'+fmtHour(c.end)+(c.nextDay?' +1':'')+' &middot; '+(vac>0?vac+' open':'full')+
          (isUnusualHour(c.start)?' <span class="dim">(early/late)</span>':'')+'</span>';
      }).join("");
      return '<div class="h">'+d+'</div><div class="slots">'+chips+'</div>';
    }).join("");
    return holidayBanner(x)+scheduleValidBanner(x)+'<div class="sgrid">'+rows+'</div>'+
      '<p class="small dim" style="margin-top:var(--s3)">'+fi.totalVacancy+' seats open across the week'+
      (SESSION.registered?', shown in your timezone.':'.')+'</p>';
  }

  function dayOptions(sel){ return ORDER.map(function(d){return '<option'+(d===sel?' selected':'')+'>'+d+'</option>';}).join(""); }
  function hourOptions(sel){ var h=""; for(var i=6;i<=22;i++){ h+='<option value="'+i+'"'+(i==sel?" selected":"")+'>'+fmtHour(i)+'</option>'; } return h; }

  function bindCounter(boxId,cntId,max){
    var b=document.getElementById(boxId), c=document.getElementById(cntId); if(!b||!c) return;
    var upd=function(){ c.textContent=b.value.length+" / "+max; c.className="counter"+(b.value.length>=max?" over":""); };
    b.addEventListener("input",upd); upd();
  }
  function mountAvailBuilder(rowsId, addId, initial, onChange){
    var draft = initial.map(function(s){ return {day:s.day,start:s.start,end:s.end}; });
    var rowsEl=document.getElementById(rowsId), addEl=document.getElementById(addId);
    if(!rowsEl) return;
    function sync(){
      rowsEl.innerHTML = draft.map(function(s,i){
        return '<div class="bldrow">'+
          '<select data-idx="'+i+'" data-f="day">'+dayOptions(s.day)+'</select>'+
          '<select data-idx="'+i+'" data-f="start">'+hourOptions(s.start)+'</select>'+
          '<span class="dim small">to</span>'+
          '<select data-idx="'+i+'" data-f="end">'+hourOptions(s.end)+'</select>'+
          (draft.length>1?'<button class="rm" data-idx="'+i+'" title="Remove">&times;</button>':'')+'</div>';
      }).join("");
      onChange(draft);
    }
    rowsEl.addEventListener("change", function(e){
      var t=e.target.closest("select"); if(!t) return;
      var idx=+t.getAttribute("data-idx"), f=t.getAttribute("data-f");
      draft[idx][f]=(f==="day")?t.value:+t.value; sync();
    });
    rowsEl.addEventListener("click", function(e){ var t=e.target.closest(".rm"); if(!t) return; draft.splice(+t.getAttribute("data-idx"),1); sync(); });
    if(addEl) addEl.addEventListener("click", function(){ draft.push({day:"Thu",start:18,end:19}); sync(); });
    sync();
  }

  /* ---------- shared left-rail nav (visitor / learner) ---------- */
  var NAV = {
    visitor:{label:"Visitor", items:[
      ["auth.html","Log in"],
      ["visitor-home.html","Home"],
      ["find-instructor.html","Find an instructor"],
      ["register.html","Register"]
    ]},
    learner:{label:"Learner \u00b7 registered", items:[
      ["learner-dashboard.html","Home"],
      ["find-instructor.html","Find an instructor"]
    ]}
  };

  return {
    SESSION:SESSION, DAYS:DAYS, ORDER:ORDER, REGIONS:REGIONS, REG_FEE:REG_FEE, FEE_SEEKER:FEE_SEEKER, COMMISSION:COMMISSION,
    INSTRUCTORS:INSTRUCTORS, TERMS:TERMS, WEEKS_PER_MONTH:WEEKS_PER_MONTH, BOOKINGS:BOOKINGS, LEVEL:LEVEL, NAV:NAV,
    saveState:saveState, loadState:loadState,
    esc:esc, money:money, shiftDay:shiftDay, fmtHour:fmtHour, fmtDate:fmtDate, addMonthsISO:addMonthsISO,
    convertSlot:convertSlot, overlaps:overlaps, isUnusualHour:isUnusualHour, instrTzOf:instrTzOf, deltaFor:deltaFor,
    formatSlots:formatSlots, rateFor:rateFor, coversDate:coversDate, hue:hue, fmtName:fmtName,
    fitInfo:fitInfo, primaryRate:primaryRate, ribbon:ribbon, priceHTML:priceHTML, fitHTML:fitHTML,
    vacancyClass:vacancyClass, card:card, holidayBanner:holidayBanner, scheduleValidBanner:scheduleValidBanner,
    weekCalendar:weekCalendar, dayOptions:dayOptions, hourOptions:hourOptions, bindCounter:bindCounter,
    mountAvailBuilder:mountAvailBuilder
  };
})();
