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

  var SESSION = { registered:false, region:null, format:null, weeklySlots:[], preferredStart:null, partnerMode:null, partnerSlots:[],
    instructorId:null, hostId:null, role:null, childId:null };
  var DAYS=["Sun","Mon","Tue","Wed","Thu","Fri","Sat"];
  var ORDER=["Mon","Tue","Wed","Thu","Fri","Sat","Sun"];
  var REGIONS_DEFAULT = {
    IN:{name:"India",       sym:"\u20b9",   tz:5.5},
    SG:{name:"Singapore",   sym:"S$",  tz:8},
    GB:{name:"UK & Europe", sym:"\u00a3",   tz:0},
    US:{name:"US & rest",   sym:"US$", tz:-5},
    AU:{name:"Australia",   sym:"A$",  tz:11},
    AE:{name:"UAE",         sym:"AED", tz:4},
    FR:{name:"France",      sym:"\u20ac",   tz:1},
    PL:{name:"Poland",      sym:"z\u0142",  tz:1},
    CN:{name:"China",       sym:"\u00a5",   tz:8}
  };
  var REG_FEE_DEFAULT = {IN:500, SG:13, GB:8, US:11, AU:14, AE:38, FR:6, PL:24, CN:43};
  var FEE_SEEKER_DEFAULT = {IN:250, SG:7, GB:4, US:6, AU:7, AE:19, FR:3, PL:12, CN:21};
  // mutable copies \u2014 admin can add regions at runtime; persisted via saveState/loadState below
  var REGIONS = JSON.parse(JSON.stringify(REGIONS_DEFAULT));
  var REG_FEE = JSON.parse(JSON.stringify(REG_FEE_DEFAULT));
  var FEE_SEEKER = JSON.parse(JSON.stringify(FEE_SEEKER_DEFAULT));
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
     perWeek:1, term:1, total:80, paymentMethod:"Card", autoRenew:false, bookedAt:"3 days ago", idxs:[2]}
  ];
  // ATTENDANCE: instructor-led class occurrences, keyed "instrId|slotIdx|date|who" -> true (present) / false (absent).
  // Populated as classes actually happen; see markAttendance/getAttendance and classSessionsFor below.
  var ATTENDANCE = {};

  var LEVEL={beginner:"Beginners",improver:"Improvers",competitive:"Competitive"};

  /* ---------- sessionStorage bridge: lets state survive navigating between pages ---------- */
  function saveState(){
    try{
      sessionStorage.setItem(STORE_KEY, JSON.stringify({SESSION:SESSION, INSTRUCTORS:INSTRUCTORS, BOOKINGS:BOOKINGS,
        HOSTS:HOSTS, HOST_BOOKINGS:HOST_BOOKINGS, QUEUE:QUEUE, PENDING:PENDING, CHILDREN:CHILDREN,
        REGIONS:REGIONS, REG_FEE:REG_FEE, FEE_SEEKER:FEE_SEEKER, ATTENDANCE:ATTENDANCE}));
    }catch(e){}
  }
  function loadState(){
    try{
      var raw=sessionStorage.getItem(STORE_KEY); if(!raw) return;
      var saved=JSON.parse(raw);
      if(saved.SESSION) for(var k in saved.SESSION) SESSION[k]=saved.SESSION[k];
      if(saved.INSTRUCTORS){ INSTRUCTORS.length=0; Array.prototype.push.apply(INSTRUCTORS, saved.INSTRUCTORS); }
      if(saved.BOOKINGS){ BOOKINGS.length=0; Array.prototype.push.apply(BOOKINGS, saved.BOOKINGS); }
      if(saved.HOSTS){ HOSTS.length=0; Array.prototype.push.apply(HOSTS, saved.HOSTS); }
      if(saved.HOST_BOOKINGS){ HOST_BOOKINGS.length=0; Array.prototype.push.apply(HOST_BOOKINGS, saved.HOST_BOOKINGS); }
      if(saved.QUEUE){ QUEUE.length=0; Array.prototype.push.apply(QUEUE, saved.QUEUE); }
      if(saved.PENDING){ PENDING.length=0; Array.prototype.push.apply(PENDING, saved.PENDING); }
      if(saved.CHILDREN){ CHILDREN.length=0; Array.prototype.push.apply(CHILDREN, saved.CHILDREN); }
      if(saved.REGIONS) for(var rk in saved.REGIONS) REGIONS[rk]=saved.REGIONS[rk];
      if(saved.REG_FEE) for(var fk in saved.REG_FEE) REG_FEE[fk]=saved.REG_FEE[fk];
      if(saved.FEE_SEEKER) for(var sk in saved.FEE_SEEKER) FEE_SEEKER[sk]=saved.FEE_SEEKER[sk];
      if(saved.ATTENDANCE) for(var ak in saved.ATTENDANCE) ATTENDANCE[ak]=saved.ATTENDANCE[ak];
    }catch(e){}
  }
  // NOTE: loadState() is called at the bottom of this module, after every
  // data array below (HOSTS, QUEUE, PENDING, CHILDREN, ...) has been
  // declared \u2014 calling it here would hit those as undefined.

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
  // Local-date-safe ISO formatter. toISOString() converts to UTC first, which silently rolls the
  // calendar date backward a day for any timezone ahead of UTC (e.g. IST) when applied to a local
  // midnight Date \u2014 exactly the kind of off-by-one that made a class land on the wrong weekday.
  function isoFromDate(d){
    var y=d.getFullYear(), m=String(d.getMonth()+1).padStart(2,"0"), dd=String(d.getDate()).padStart(2,"0");
    return y+"-"+m+"-"+dd;
  }
  function addDaysISO(iso,days){
    var d=new Date(iso+"T00:00:00");
    d.setDate(d.getDate()+days);
    return isoFromDate(d);
  }
  function todayISO(){ return isoFromDate(new Date()); }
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

  function ribbonSVG(ok){
    var fill = ok ? "var(--good)" : "var(--warn)";
    return '<svg width="16" height="19" viewBox="0 0 20 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">'+
        '<circle cx="10" cy="8" r="7" fill="'+fill+'"/>'+
        '<path d="M5 13 L3 22 L10 18 L17 22 L15 13" fill="'+fill+'"/>'+
        (ok?'<path d="M6.5 8.2 L9 10.6 L13.5 5.8" stroke="#fff" stroke-width="1.7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
            :'<circle cx="10" cy="8" r="1.6" fill="#fff"/>')+
      '</svg>';
  }
  function ribbon(x){
    var ok=x.verified;
    var title = ok ? (x.cred?esc(x.cred):"Verified") : "Being checked by a person";
    return '<span class="rbadge" title="'+title+'" aria-label="'+(ok?"Verified":"In review")+'">'+ribbonSVG(ok)+'</span>';
  }
  // Compact key explaining what the ribbon colours mean \u2014 shown once near any list of ribboned cards,
  // since the ribbon itself only reveals its meaning on hover (title attr), which mobile/keyboard users miss.
  function ribbonLegend(){
    return '<div class="legend-row">'+
      '<span class="legend-item">'+ribbonSVG(true)+'<span>Verified &mdash; a federation master-points record was matched</span></span>'+
      '<span class="legend-item">'+ribbonSVG(false)+'<span>Being checked &mdash; a person is reviewing their application</span></span>'+
    '</div>';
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

  /* ---------- partner hosts (paid, publish a schedule + fee) ---------- */
  var HOSTS = [
    {id:"anjali", name:"Anjali Desai", init:"AD", city:"Mumbai", tz:"IST", cred:"BFI 1,150 master points", verified:true,
     std:"competitive", sys:"Precision, Italian carding", modes:["inperson","online"], holidays:[],
     scheduleFrom:"2026-08-01", scheduleTo:"2027-02-01",
     slots:[{day:"Sat",start:16,end:18,cap:1,enrolled:1},{day:"Sun",start:10,end:12,cap:1,enrolled:0},{day:"Wed",start:19,end:21,cap:1,enrolled:0}],
     rates:[{region:"IN",fee:600},{region:"SG",fee:16},{region:"GB",fee:11},{region:"US",fee:14}],
     bio:"Looking for one partner for the BFI Nationals in November and the two regionals before it. Steady rather than flashy."},
    {id:"priya", name:"Priya Raman", init:"PR", city:"Chennai", tz:"IST", cred:"BFI 2,100 master points", verified:true,
     std:"competitive", sys:"2/1 Game Force, Lavinthal", modes:["inperson"], holidays:[],
     scheduleFrom:"2026-07-01", scheduleTo:"2027-07-01",
     slots:[{day:"Thu",start:19,end:21,cap:1,enrolled:0},{day:"Sat",start:15,end:17,cap:1,enrolled:1}],
     rates:[{region:"IN",fee:800},{region:"SG",fee:22}],
     bio:"I teach during the week and play on Thursdays. Would like a partner who treats a club night as practice."},
    {id:"tan", name:"Tan Wei Ming", init:"TW", city:"Singapore", tz:"SGT", cred:"WBF registered", verified:true,
     std:"improver", sys:"SAYC, standard signals", modes:["online"], holidays:[],
     scheduleFrom:"2026-08-15", scheduleTo:"2027-02-15",
     slots:[{day:"Mon",start:20,end:21,cap:1,enrolled:0},{day:"Thu",start:20,end:21,cap:1,enrolled:0}],
     rates:[{region:"SG",fee:18},{region:"IN",fee:550},{region:"GB",fee:9}],
     bio:"Online only, twice a week, same time each week. Rebuilding after a long gap."},
    {id:"vikramh", name:"Vikram Rao", init:"VR", city:"Bengaluru", tz:"IST", cred:"ACBL 480 master points", verified:false,
     std:"improver", sys:"2/1 Game Force, Bergen raises, standard carding", modes:["inperson","online"], holidays:[],
     scheduleFrom:"2026-09-01", scheduleTo:"2026-11-01",
     slots:[{day:"Tue",start:19,end:20,cap:1,enrolled:0},{day:"Sun",start:16,end:17,cap:1,enrolled:0}],
     rates:[{region:"IN",fee:400}],
     bio:"Steady rather than flashy. Want the same pairs event every fortnight for a year. Currently being checked by a person here."}
  ];
  var HOST_BOOKINGS = [
    {id:1, who:"Farah", age:"38", region:"GB", host:"anjali", total:11, paymentMethod:"Card", bookedAt:"5 days ago", idx:0}
  ];

  function modeName(m){ return m==="inperson" ? "in-person" : "online"; }
  function hostRateFor(x,region){ var m=x.rates.filter(function(r){return r.region===region;}); return m.length?m[0]:null; }
  function hostDeltaFor(x){ var it=instrTzOf(x); return (SESSION.region ? REGIONS[SESSION.region].tz : it) - it; }
  function hostFitInfo(x){
    var delta=hostDeltaFor(x);
    var converted = x.slots.map(function(s){ return convertSlot(s,delta); });
    var matched = SESSION.partnerSlots.length ? converted.filter(function(c){
      return SESSION.partnerSlots.some(function(w){ return w.day===c.day && overlaps(c.start,c.end,w.start,w.end); }); }) : [];
    var totalVacancy = converted.reduce(function(a,c){ return a+Math.max(0,c.cap-c.enrolled); },0);
    var matchVacancy = matched.reduce(function(a,c){ return a+Math.max(0,c.cap-c.enrolled); },0);
    return { converted:converted, matched:matched, totalVacancy:totalVacancy, matchVacancy:matchVacancy };
  }
  function hostPrimaryRate(x){
    if(!SESSION.registered || !SESSION.region || !SESSION.partnerMode) return null;
    if((x.modes||[]).indexOf(SESSION.partnerMode)<0) return null;
    var r=hostRateFor(x,SESSION.region); if(!r || !r.fee) return null;
    return { amount:r.fee };
  }
  function hostPriceHTML(x){
    if(!SESSION.registered) return '<span class="cta">Register to see fee</span>';
    if(!SESSION.partnerMode) return '<span class="cta">Choose in-person or online</span>';
    if((x.modes||[]).indexOf(SESSION.partnerMode)<0) return '<span class="cta">Not offered this way</span>';
    var pr=hostPrimaryRate(x);
    if(!pr) return '<span class="cta">Not offered here</span>';
    return '<span class="amt">'+money(SESSION.region,pr.amount)+'</span><span class="unit">/session</span>';
  }
  function hostFitHTML(x){
    if(!SESSION.registered || !SESSION.partnerMode) return '<span class="pc-fit"></span>';
    if((x.modes||[]).indexOf(SESSION.partnerMode)<0) return '<span class="pc-fit nomatch">Doesn\u2019t offer '+modeName(SESSION.partnerMode)+'</span>';
    var fi=hostFitInfo(x);
    if(SESSION.partnerSlots.length && fi.matched.length){
      var m=fi.matched[0];
      return '<span class="pc-fit match"><span class="fchk">&#10003;</span>'+
        fmtHour(m.start)+' '+m.day+(fi.matched.length>1?' +'+(fi.matched.length-1):'')+' &middot; '+fi.matchVacancy+' left</span>';
    }
    return '<span class="pc-fit nomatch">'+fi.totalVacancy+' seat'+(fi.totalVacancy!==1?'s':'')+' this week</span>';
  }
  // Symbol instead of relying on text alone: a pin for in-person, a screen for online \u2014 reads at a glance
  // in a scanned list of cards, same idea as the ribbon, with the word kept alongside for clarity.
  function modeIcon(m){
    if(m==="inperson"){
      return '<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2C7.6 2 4 5.6 4 10c0 6 8 12 8 12s8-6 8-12c0-4.4-3.6-8-8-8zm0 11a3 3 0 110-6 3 3 0 010 6z" fill="currentColor"/></svg>';
    }
    return '<svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="4.5" width="19" height="12.5" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M8 21h8M12 17v4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
  }
  function modeTags(x){ return (x.modes||[]).map(function(m){
    return '<span class="cite modetag">'+modeIcon(m)+(m==="inperson"?"In-person":"Online")+'</span>';
  }).join(" "); }
  function hostCard(x, clickable){
    var tag = clickable===false ? "div" : "button";
    return "<"+tag+' class="pcard"'+(clickable===false?"":' data-host="'+x.id+'"')+">"+
      '<div class="pc-top"><div class="avatar" style="background:hsl('+hue(x.name)+',58%,88%); color:hsl('+hue(x.name)+',60%,28%)">'+x.init+'</div>'+
      '<div class="pc-id"><div class="nrow"><h3>'+esc(x.name)+'</h3>'+ribbon(x)+'</div>'+
      '<div class="where">'+esc(x.city)+' \u00b7 '+esc(x.cred)+' \u00b7 '+modeTags(x)+'</div></div></div>'+
      '<div class="pc-bio">'+esc(x.bio)+'</div>'+
      '<div class="pc-stats">'+esc(x.sys)+'</div>'+
      '<div class="pc-foot">'+hostFitHTML(x)+'<div class="pc-price">'+hostPriceHTML(x)+'</div></div>'+
    "</"+tag+">";
  }
  function hostWeekCalendar(x){
    var fi=hostFitInfo(x);
    var byDay={}; ORDER.forEach(function(d){byDay[d]=[];});
    fi.converted.forEach(function(c){ byDay[c.day].push(c); });
    var rows = ORDER.filter(function(d){return byDay[d].length;}).map(function(d){
      var chips = byDay[d].sort(function(a,b){return a.start-b.start;}).map(function(c){
        var vac=Math.max(0,c.cap-c.enrolled);
        var fits = SESSION.partnerSlots.some(function(w){ return w.day===c.day && overlaps(c.start,c.end,w.start,w.end); });
        return '<span class="slot'+(fits?' fit':'')+'">'+fmtHour(c.start)+'&ndash;'+fmtHour(c.end)+(c.nextDay?' +1':'')+' &middot; '+(vac>0?vac+' open':'full')+
          (isUnusualHour(c.start)?' <span class="dim">(early/late)</span>':'')+'</span>';
      }).join("");
      return '<div class="h">'+d+'</div><div class="slots">'+chips+'</div>';
    }).join("");
    return holidayBanner(x)+scheduleValidBanner(x)+'<div class="sgrid">'+rows+'</div>'+
      '<p class="small dim" style="margin-top:var(--s3)">'+fi.totalVacancy+' seats open across the week'+
      (SESSION.registered?', shown in your timezone.':'.')+'</p>';
  }

  /* ---------- instructor-led class sessions: dated occurrences + attendance ----------
   * A booking (learner + instructor slot indexes, a term in months) implies a weekly-recurring
   * series of dated class occurrences. This turns that implicit series into an explicit list so
   * both sides have something concrete to look at: a join link per class, and (past the date) who showed up.
   */
  function nextWeekdayOnOrAfter(iso, dayName){
    var d=new Date(iso+"T00:00:00"), want=DAYS.indexOf(dayName);
    while(d.getDay()!==want) d.setDate(d.getDate()+1);
    return isoFromDate(d);
  }
  // A real, working video room (Jitsi Meet \u2014 free, open-source, needs no account) instead of a
  // placeholder link. The room name is a long deterministic hash of instructor+slot+date, salted, so
  // it's stable across reloads but not guessable from the class's public details. IMPORTANT: this is
  // front-end-only access control \u2014 BridgeOS only shows a way into this room to the instructor and the
  // learners actually booked into this occurrence (see instructor/learner dashboards), but Jitsi's
  // public server has no concept of "who's allowed in this room": anyone holding the raw room URL could
  // still join. Real per-user enforcement needs a backend minting short-lived signed tokens, which this
  // static prototype doesn't have. What we *can* do without a backend: never show the raw meet.jit.si
  // URL anywhere in BridgeOS \u2014 dashboards link to our own join-class.html, which embeds the call via
  // Jitsi's IFrame API, so the address bar stays on our domain and the on-screen title reads as the
  // instructor/date/time instead of the room's random slug.
  function videoRoomName(instrId, idx, date){
    var raw=instrId+"|"+idx+"|"+date+"|bridgeos-room-salt-v1";
    var h1=raw.split("").reduce(function(a,c){return (a*33+c.charCodeAt(0))>>>0;},5381);
    var h2=raw.split("").reduceRight(function(a,c){return (a*131+c.charCodeAt(0))>>>0;},17);
    return "BridgeOS-"+h1.toString(36)+h2.toString(36);
  }
  function videoRoomURL(instrId, idx, date){ return "https://meet.jit.si/"+videoRoomName(instrId, idx, date); }
  // Opaque-enough composite key identifying one class occurrence, carried in join-class.html's query
  // string instead of the raw video URL. Not encryption \u2014 anyone can decode it \u2014 it just keeps the
  // actual meet.jit.si link (and its guessable-if-you-try room slug) out of the visible address bar.
  function encodeSessionToken(instrId, idx, date){ return encodeURIComponent(instrId+"|"+idx+"|"+date); }
  function decodeSessionToken(token){
    if(!token) return null;
    var parts;
    try{ parts=decodeURIComponent(token).split("|"); }catch(e){ return null; }
    if(parts.length!==3) return null;
    var idx=parseInt(parts[1],10);
    if(isNaN(idx)) return null;
    return {instrId:parts[0], idx:idx, date:parts[2]};
  }
  function classJoinPageLink(instrId, idx, date){ return "join-class.html?s="+encodeSessionToken(instrId, idx, date); }
  function attendanceKey(instrId, idx, date, who){ return instrId+"|"+idx+"|"+date+"|"+who; }
  function markAttendance(instrId, idx, date, who, present){
    ATTENDANCE[attendanceKey(instrId, idx, date, who)] = !!present;
    saveState();
  }
  function getAttendance(instrId, idx, date, who){
    var k=attendanceKey(instrId, idx, date, who);
    return Object.prototype.hasOwnProperty.call(ATTENDANCE,k) ? ATTENDANCE[k] : null; // null = not yet marked
  }
  // Every dated occurrence implied by one booking (one row per selected weekly slot, per week of the term).
  function classSessionsFor(booking, x){
    if(!booking.idxs || !booking.idxs.length || !x) return [];
    var start = booking.startDate || todayISO();
    var weeks = (booking.term||1)*WEEKS_PER_MONTH;
    var today = todayISO(), out=[];
    booking.idxs.forEach(function(idx){
      var slot=x.slots[idx]; if(!slot) return;
      var first=nextWeekdayOnOrAfter(start, slot.day);
      for(var w=0; w<weeks; w++){
        var date=addDaysISO(first, w*7);
        out.push({ bookingId:booking.id, instrId:x.id, idx:idx, date:date,
          day:slot.day, start:slot.start, end:slot.end, fmt:slot.fmt, who:booking.who,
          status: date<today ? "completed" : (date===today ? "today" : "upcoming"),
          link: classJoinPageLink(x.id, idx, date) });
      }
    });
    out.sort(function(a,b){ return a.date<b.date?-1:a.date>b.date?1:0; });
    return out;
  }
  // Same series, grouped by instructor \u2014 one row per (slot, date), rostering every learner booked into it.
  // Group classes can have several learners sharing one occurrence; 1:1 classes have exactly one.
  function instructorOccurrences(x){
    var mine=BOOKINGS.filter(function(b){return b.instr===x.id;});
    var map={};
    mine.forEach(function(b){
      classSessionsFor(b,x).forEach(function(s){
        var key=s.idx+"|"+s.date;
        if(!map[key]) map[key]={idx:s.idx, date:s.date, day:s.day, start:s.start, end:s.end, fmt:s.fmt,
          status:s.status, link:s.link, roster:[]};
        map[key].roster.push({who:s.who, bookingId:s.bookingId});
      });
    });
    return Object.keys(map).map(function(k){return map[k];}).sort(function(a,b){
      return a.date===b.date ? a.start-b.start : (a.date<b.date?-1:1);
    });
  }
  // Every dated session across all of one learner's bookings, most recent first.
  function learnerSessions(who){
    var mine=BOOKINGS.filter(function(b){return b.who===who;});
    var out=[];
    mine.forEach(function(b){
      var x=INSTRUCTORS.filter(function(i){return i.id===b.instr;})[0]; if(!x) return;
      classSessionsFor(b,x).forEach(function(s){ s.instrName=x.name; out.push(s); });
    });
    return out.sort(function(a,b){ return a.date===b.date ? a.start-b.start : (a.date>b.date?-1:1); });
  }

  /* ---------- generic schedule / rate / holiday builders (used by any registration or dashboard page) ---------- */
  function mountScheduler(prefix, targetObj, hasFormat, onChange){
    var draft = targetObj.slots.map(function(s){ return {day:s.day,start:s.start,end:s.end,fmt:s.fmt,cap:s.cap}; });
    var rowsEl=document.getElementById(prefix+"Rows"), sumEl=document.getElementById(prefix+"Summary"), addEl=document.getElementById(prefix+"Add");
    if(!rowsEl) return;
    function sync(){
      rowsEl.innerHTML = draft.map(function(s,i){
        return '<div class="bldrow">'+
          '<select data-idx="'+i+'" data-f="day">'+dayOptions(s.day)+'</select>'+
          '<select data-idx="'+i+'" data-f="start">'+hourOptions(s.start)+'</select>'+
          '<span class="dim small">to</span>'+
          '<select data-idx="'+i+'" data-f="end">'+hourOptions(s.end)+'</select>'+
          (hasFormat ? '<select data-idx="'+i+'" data-f="fmt"><option value="group"'+(s.fmt==="group"?" selected":"")+'>Small group</option>'+
            '<option value="1to1"'+(s.fmt==="1to1"?" selected":"")+'>One-to-one</option></select>' : '')+
          '<input data-idx="'+i+'" data-f="cap" type="number" min="1" max="12" value="'+s.cap+'"><span class="dim small">seats</span>'+
          '<button class="rm" data-idx="'+i+'" title="Remove">&times;</button></div>';
      }).join("");
      if(sumEl) sumEl.textContent = draft.length+" session"+(draft.length!==1?"s":"")+" broadcast";
      targetObj.slots = draft.map(function(s){return {day:s.day,start:+s.start,end:+s.end,fmt:s.fmt||undefined,cap:+s.cap,enrolled:(targetObj.slots[0]&&targetObj.slots[0].enrolled)||0};});
      if(onChange) onChange();
    }
    rowsEl.addEventListener("change", function(e){
      var t=e.target.closest("select,input"); if(!t) return;
      var idx=+t.getAttribute("data-idx"), f=t.getAttribute("data-f");
      draft[idx][f] = (f==="start"||f==="end"||f==="cap") ? +t.value : t.value; sync();
    });
    rowsEl.addEventListener("click", function(e){ var t=e.target.closest(".rm"); if(!t) return; draft.splice(+t.getAttribute("data-idx"),1); sync(); });
    if(addEl) addEl.addEventListener("click", function(){ draft.push(hasFormat?{day:"Mon",start:18,end:20,fmt:"group",cap:4}:{day:"Mon",start:18,end:20,cap:1}); sync(); });
    sync();
  }
  function mountScheduleDates(fromId, monthsId, noteId, targetObj, onChange){
    var fromEl=document.getElementById(fromId), monthsEl=document.getElementById(monthsId), noteEl=document.getElementById(noteId);
    if(!fromEl) return;
    function sync(){
      targetObj.scheduleFrom=fromEl.value; targetObj.scheduleTo=addMonthsISO(fromEl.value, +monthsEl.value);
      if(noteEl) noteEl.textContent = "Published "+fmtDate(targetObj.scheduleFrom)+" \u2013 "+fmtDate(targetObj.scheduleTo)+" ("+monthsEl.options[monthsEl.selectedIndex].text+").";
      if(onChange) onChange();
    }
    fromEl.addEventListener("change",sync); monthsEl.addEventListener("change",sync); sync();
  }
  var rateBuilders=[];
  function mountRateBuilder(prefix, targetObj, hasGroup, onChange){
    var draft = targetObj.rates.map(function(r){ return hasGroup ? {region:r.region,one:r.one,grp:r.grp} : {region:r.region,fee:r.fee}; });
    var rowsEl=document.getElementById(prefix+"Rows"), sumEl=document.getElementById(prefix+"Summary"), addEl=document.getElementById(prefix+"Add");
    if(!rowsEl) return;
    function availableRegions(idx){ return Object.keys(REGIONS).filter(function(k){ return k===draft[idx].region || !draft.some(function(d,j){return j!==idx && d.region===k;}); }); }
    function preview(regionCode){
      if(!targetObj.slots.length) return "Add a session below to preview the time difference.";
      var s=targetObj.slots[0], it=instrTzOf(targetObj), delta=REGIONS[regionCode].tz-it, c=convertSlot(s,delta);
      return "Your "+s.day+" "+fmtHour(s.start)+" session = "+c.day+" "+fmtHour(c.start)+" there"+(c.nextDay?" (next day)":"")+(isUnusualHour(c.start)?" \u2014 an unusual hour there":"");
    }
    function sync(){
      rowsEl.innerHTML = draft.map(function(r,i){
        return '<div class="bldrow" style="flex-direction:column; align-items:stretch">'+
          '<div class="row" style="flex-wrap:nowrap; gap:8px">'+
          '<select data-idx="'+i+'" data-f="region">'+availableRegions(i).map(function(k){return '<option value="'+k+'"'+(k===r.region?" selected":"")+'>'+REGIONS[k].name+'</option>';}).join("")+'</select>'+
          (hasGroup
            ? '<input data-idx="'+i+'" data-f="one" type="number" min="0" value="'+r.one+'" title="One-to-one rate"><span class="dim small">1:1</span>'+
              '<input data-idx="'+i+'" data-f="grp" type="number" min="0" value="'+r.grp+'" title="Small group rate"><span class="dim small">group, '+REGIONS[r.region].sym+'/hr</span>'
            : '<input data-idx="'+i+'" data-f="fee" type="number" min="0" value="'+r.fee+'"><span class="dim small">'+REGIONS[r.region].sym+'/session</span>')+
          '<button class="rm" data-idx="'+i+'" title="Remove">&times;</button></div>'+
          '<div class="bldnote">'+preview(r.region)+'</div></div>';
      }).join("");
      if(sumEl) sumEl.textContent = draft.length+" region"+(draft.length!==1?"s":"")+" priced";
      targetObj.rates = draft.map(function(r){return hasGroup ? {region:r.region,one:+r.one,grp:+r.grp} : {region:r.region,fee:+r.fee};});
      if(onChange) onChange();
      if(addEl) addEl.disabled = draft.length>=Object.keys(REGIONS).length;
    }
    rowsEl.addEventListener("change", function(e){
      var t=e.target.closest("select,input"); if(!t) return;
      var idx=+t.getAttribute("data-idx"), f=t.getAttribute("data-f");
      draft[idx][f] = (f==="one"||f==="grp"||f==="fee") ? +t.value : t.value; sync();
    });
    rowsEl.addEventListener("click", function(e){ var t=e.target.closest(".rm"); if(!t) return; draft.splice(+t.getAttribute("data-idx"),1); sync(); });
    if(addEl) addEl.addEventListener("click", function(){
      var used=draft.map(function(d){return d.region;}), free=Object.keys(REGIONS).filter(function(k){return used.indexOf(k)<0;});
      if(!free.length) return; draft.push(hasGroup?{region:free[0],one:0,grp:0}:{region:free[0],fee:0}); sync();
    });
    sync();
    rateBuilders.push(sync);
  }
  function refreshRatePreviews(){ rateBuilders.forEach(function(fn){ fn(); }); }
  function mountHolidayBuilder(prefix, targetObj, onChange){
    var draft = (targetObj.holidays||[]).map(function(h){ return {label:h.label,from:h.from,to:h.to}; });
    var rowsEl=document.getElementById(prefix+"Rows"), addEl=document.getElementById(prefix+"Add");
    if(!rowsEl) return;
    function sync(){
      rowsEl.innerHTML = draft.length ? draft.map(function(h,i){
        return '<div class="bldrow">'+
          '<input data-idx="'+i+'" data-f="label" class="txt" value="'+esc(h.label)+'" placeholder="Reason">'+
          '<input data-idx="'+i+'" data-f="from" type="date" value="'+h.from+'">'+
          '<span class="dim small">to</span>'+
          '<input data-idx="'+i+'" data-f="to" type="date" value="'+h.to+'">'+
          '<button class="rm" data-idx="'+i+'" title="Remove">&times;</button></div>';
      }).join("") : '<p class="small dim">No breaks published.</p>';
      targetObj.holidays = draft.slice();
      if(onChange) onChange();
    }
    rowsEl.addEventListener("change", function(e){
      var t=e.target.closest("input"); if(!t) return;
      draft[+t.getAttribute("data-idx")][t.getAttribute("data-f")]=t.value; sync();
    });
    rowsEl.addEventListener("click", function(e){ var t=e.target.closest(".rm"); if(!t) return; draft.splice(+t.getAttribute("data-idx"),1); sync(); });
    if(addEl) addEl.addEventListener("click", function(){ draft.push({label:"Break",from:"2026-12-25",to:"2026-12-26"}); sync(); });
    sync();
  }

  /* ---------- admin: verification queue, region management ---------- */
  var QUEUE=[
    {n:"Sandeep Kulkarni", route:"No register match", ev:"2 references \u00b7 Mumbai Bridge Club", due:"Tomorrow 14:32", left:"21h"},
    {n:"Vikram Rao", route:"No register match", ev:"2 references \u00b7 club member since 2015", due:"Tomorrow 09:10", left:"16h"},
    {n:"Grace Lin", route:"No register match", ev:"2 references \u00b7 teaches at a school", due:"Tomorrow 17:45", left:"24h"}
  ];
  var PENDING = []; // applications awaiting manual review: {id, kind:'instructor'|'host', draft}

  function submitForReview(kind, draft, evidence){
    var pid = "pend-"+Date.now();
    draft.verified = false;
    draft.pendingId = pid;
    PENDING.push({id:pid, kind:kind, draft:draft});
    QUEUE.push({n:draft.name, route:"No register match", ev:evidence||"References submitted",
      due:"Within 1 working day", left:"~24h", pendingId:pid});
    saveState();
  }
  function myApplicationStatus(kind, id){
    if(!id) return "none";
    var arr = kind==="instructor" ? INSTRUCTORS : HOSTS;
    if(arr.some(function(x){return x.id===id;})) return "active";
    if(PENDING.some(function(x){return x.draft.id===id;})) return "pending";
    return "none";
  }
  function approveApplication(queueIdx){
    var row = QUEUE[queueIdx]; if(!row) return null;
    var result = null;
    if(row.pendingId){
      var match = PENDING.filter(function(x){return x.id===row.pendingId;})[0];
      if(match){
        match.draft.verified = true;
        match.draft.cred = match.draft.cred || "Verified by BridgeOS staff";
        if(match.kind==="instructor") INSTRUCTORS.push(match.draft); else HOSTS.push(match.draft);
        var kept = PENDING.filter(function(x){return x.id!==row.pendingId;});
        PENDING.length=0; Array.prototype.push.apply(PENDING, kept);
        result = {kind:match.kind, id:match.draft.id, name:match.draft.name};
      }
    }
    QUEUE.splice(queueIdx,1);
    saveState();
    return result;
  }
  function rejectApplication(queueIdx){
    var row = QUEUE[queueIdx]; if(!row) return;
    if(row.pendingId){
      var kept = PENDING.filter(function(x){return x.id!==row.pendingId;});
      PENDING.length=0; Array.prototype.push.apply(PENDING, kept);
    }
    QUEUE.splice(queueIdx,1);
    saveState();
  }
  function addRegion(code, name, sym, tz, providerFee, seekerFee){
    code = code.toUpperCase().trim();
    if(!code || REGIONS[code]) return false;
    REGIONS[code] = {name:name, sym:sym, tz:tz};
    REG_FEE[code] = providerFee;
    FEE_SEEKER[code] = seekerFee;
    saveState();
    return true;
  }

  /* ---------- guardian-created child logins ---------- */
  var CHILDREN = []; // {id, name, guardianRegion, username, pin, canSpend:false}
  function createChildAccount(name, guardianRegion){
    var slug = name.toLowerCase().replace(/[^a-z]+/g,".").replace(/^\.+|\.+$/g,"") || "learner";
    var suffix = Math.floor(100+Math.random()*900);
    var username = slug+suffix;
    var pin = String(Math.floor(100000+Math.random()*900000));
    var child = {id:"child-"+Date.now(), name:name, guardianRegion:guardianRegion, username:username, pin:pin, canSpend:false};
    CHILDREN.push(child);
    saveState();
    return child;
  }
  function findChildByUsername(username){
    return CHILDREN.filter(function(c){return c.username===(username||"").trim().toLowerCase();})[0] || null;
  }

  /* ---------- account: logout, multi-persona ----------
   * A session can genuinely hold more than one persona at once: SESSION.instructorId and
   * SESSION.hostId are independent of each other and of SESSION.registered/role, so someone who
   * registered as both a learner and an instructor keeps both simultaneously. The one real
   * constraint is that "learner" and "seeker" share the same registered+role field, so only one
   * of those two can be active at a time \u2014 registering as the other replaces it, it doesn't add
   * a second persona. myPersonas() reports exactly what the session currently holds, so the nav
   * can offer a real switch between them instead of a fake one.
   */
  function myPersonas(){
    var list=[];
    if(SESSION.childId){
      var c=CHILDREN.filter(function(x){return x.id===SESSION.childId;})[0];
      list.push({key:"child", label:c?"Signed in as "+c.name:"Child account", href:"learner-dashboard.html"});
    } else if(SESSION.registered && SESSION.role==="learner"){
      list.push({key:"learner", label:"Learner", href:"learner-dashboard.html"});
    } else if(SESSION.registered && SESSION.role==="seeker"){
      list.push({key:"seeker", label:"Partner seeker", href:"seeker-dashboard.html"});
    }
    if(SESSION.instructorId) list.push({key:"instructor", label:"Instructor", href:"instructor-dashboard.html"});
    if(SESSION.hostId) list.push({key:"host", label:"Partner host", href:"host-dashboard.html"});
    return list;
  }
  // Clears who's signed in; keeps the shared mock catalog (instructors, hosts, bookings, regions)
  // untouched \u2014 those aren't "this user's data" in the prototype, they're the shared demo dataset.
  function logout(){
    SESSION.registered=false; SESSION.role=null; SESSION.instructorId=null; SESSION.hostId=null; SESSION.childId=null;
    SESSION.region=null; SESSION.format=null; SESSION.weeklySlots=[]; SESSION.preferredStart=null;
    SESSION.partnerMode=null; SESSION.partnerSlots=[];
    saveState();
  }

  /* ---------- shared left-rail nav, per role ---------- */
  var NAV = {
    visitor:{label:"Visitor", items:[
      ["auth.html","Log in"],
      ["visitor-home.html","Home"],
      ["find-instructor.html","Find an instructor"],
      ["find-partner.html","Find a partner"],
      ["register.html","Register"]
    ]},
    learner:{label:"Learner \u00b7 registered", items:[
      ["learner-dashboard.html","Home"],
      ["find-instructor.html","Find an instructor"],
      ["find-partner.html","Find a partner"]
    ]},
    child:{label:"Child account", items:[
      ["learner-dashboard.html","Home"],
      ["find-instructor.html","Find an instructor"]
    ]},
    instructor:{label:"Instructor", items:[
      ["instructor-dashboard.html","Bookings"],
      ["instructor-earnings.html","Earnings & payouts"],
      ["instructor-profile.html","My profile"]
    ]},
    seeker:{label:"Seeker \u00b7 registered", items:[
      ["seeker-dashboard.html","Home"],
      ["find-partner.html","Find a partner"]
    ]},
    host:{label:"Host", items:[
      ["host-dashboard.html","Bookings"],
      ["host-earnings.html","Earnings & payouts"],
      ["host-profile.html","My profile"]
    ]},
    admin:{label:"Admin", items:[
      ["admin.html","Verification queue"],
      ["admin-regions.html","Countries & regions"]
    ]}
  };

  // Seed demo history: back-date Thomas's booking so a couple of Wednesday classes already show as
  // completed, with attendance already marked \u2014 lets both dashboards demonstrate the feature immediately,
  // without waiting for real time to pass. Must run after classSessionsFor/addDaysISO are defined above.
  (function seedAttendanceDemo(){
    var b=BOOKINGS[0], x=INSTRUCTORS.filter(function(i){return i.id===b.instr;})[0];
    if(!b || !x) return;
    b.startDate = addDaysISO(todayISO(), -21);
    var past=classSessionsFor(b,x).filter(function(s){return s.status==="completed";});
    past.forEach(function(s,i){ ATTENDANCE[attendanceKey(x.id,s.idx,s.date,s.who)] = (i!==1); }); // one absence, rest present
  })();

  loadState(); // must run after every var above is declared \u2014 see note near saveState/loadState

  return {
    SESSION:SESSION, DAYS:DAYS, ORDER:ORDER, REGIONS:REGIONS, REG_FEE:REG_FEE, FEE_SEEKER:FEE_SEEKER, COMMISSION:COMMISSION,
    INSTRUCTORS:INSTRUCTORS, HOSTS:HOSTS, TERMS:TERMS, WEEKS_PER_MONTH:WEEKS_PER_MONTH, BOOKINGS:BOOKINGS, HOST_BOOKINGS:HOST_BOOKINGS,
    LEVEL:LEVEL, NAV:NAV, QUEUE:QUEUE, PENDING:PENDING, CHILDREN:CHILDREN,
    saveState:saveState, loadState:loadState, addRegion:addRegion,
    submitForReview:submitForReview, approveApplication:approveApplication, rejectApplication:rejectApplication,
    myApplicationStatus:myApplicationStatus, createChildAccount:createChildAccount, findChildByUsername:findChildByUsername,
    myPersonas:myPersonas, logout:logout,
    esc:esc, money:money, shiftDay:shiftDay, fmtHour:fmtHour, fmtDate:fmtDate, addMonthsISO:addMonthsISO,
    convertSlot:convertSlot, overlaps:overlaps, isUnusualHour:isUnusualHour, instrTzOf:instrTzOf, deltaFor:deltaFor,
    formatSlots:formatSlots, rateFor:rateFor, coversDate:coversDate, hue:hue, fmtName:fmtName, modeName:modeName,
    fitInfo:fitInfo, primaryRate:primaryRate, ribbon:ribbon, ribbonSVG:ribbonSVG, ribbonLegend:ribbonLegend,
    priceHTML:priceHTML, fitHTML:fitHTML,
    vacancyClass:vacancyClass, card:card, holidayBanner:holidayBanner, scheduleValidBanner:scheduleValidBanner,
    weekCalendar:weekCalendar, dayOptions:dayOptions, hourOptions:hourOptions, bindCounter:bindCounter,
    mountAvailBuilder:mountAvailBuilder, mountScheduler:mountScheduler, mountScheduleDates:mountScheduleDates,
    mountRateBuilder:mountRateBuilder, refreshRatePreviews:refreshRatePreviews, mountHolidayBuilder:mountHolidayBuilder,
    hostRateFor:hostRateFor, hostDeltaFor:hostDeltaFor, hostFitInfo:hostFitInfo, hostPrimaryRate:hostPrimaryRate,
    hostPriceHTML:hostPriceHTML, hostFitHTML:hostFitHTML, hostCard:hostCard, hostWeekCalendar:hostWeekCalendar,
    modeTags:modeTags, modeIcon:modeIcon,
    addDaysISO:addDaysISO, todayISO:todayISO, attendanceKey:attendanceKey,
    videoRoomName:videoRoomName, videoRoomURL:videoRoomURL, encodeSessionToken:encodeSessionToken,
    decodeSessionToken:decodeSessionToken, classJoinPageLink:classJoinPageLink,
    markAttendance:markAttendance, getAttendance:getAttendance, classSessionsFor:classSessionsFor,
    instructorOccurrences:instructorOccurrences, learnerSessions:learnerSessions
  };
})();
