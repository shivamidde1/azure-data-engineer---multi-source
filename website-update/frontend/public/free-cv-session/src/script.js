{
const $=id=>document.getElementById(id);
const ic={
 pub:'<svg viewBox="0 0 24 24"><path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 12h7M9 16h7"/></svg>',
 conf:'<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 21h8M7 12l3-3 2 2 4-4"/></svg>',
 bls:'<svg viewBox="0 0 24 24"><path d="M12 20s-8-4.6-8-10.2A4.4 4.4 0 0 1 12 7a4.4 4.4 0 0 1 8 2.8C20 15.4 12 20 12 20z"/><path d="M6 12h3l1.5-3 2.5 6 1.5-3H18"/></svg>',
 emr:'<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M7 9h4M7 12h7M16 8v4M14 10h4"/></svg>',
 work:'<svg viewBox="0 0 24 24"><rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2M12 11v5M9.5 13.5h5"/></svg>'
};

// The five CV sections: [icon, title, pitch, bullets, ERAS section, short label, CV note, bar %]
const P=[
 ['pub','Research publications','Programs want proof you can think scientifically. A mentor guides you from topic to submission, so every paper is one you can explain line by line.',
  ['Case reports, original research, systematic reviews and meta-analyses','Journals indexed in PubMed and other recognised databases'],'ERAS: Publications','Research publications','Indexed journals',82],
 ['conf','International conferences','Presenting your work shows initiative and confidence. We prepare you to take your research to international and US specialty meetings.',
  ['Abstract writing and submission to suitable conferences','Poster design and oral presentation coaching'],'ERAS: Presentations','International conferences','Poster · oral',68],
 ['bls','BLS and ACLS workshop','Many US programs expect a valid BLS and ACLS certificate by your start date. Get both in one hands-on workshop.',
  ['High-quality CPR, AED use and airway skills on manikins','Certificate on completion for your application'],'ERAS: Certifications','BLS & ACLS','Certified',52],
 ['emr','EMR and RCM training','US hospitals run on electronic medical records and a billing system most IMGs have never seen. Learn both before your first rotation.',
  ['EMR: charts, SOAP and progress notes, orders, e-prescribing','RCM: ICD-10 and CPT coding, claims, billing and insurance basics'],'ERAS: Training','EMR & RCM training','US workflows',60],
 ['work','Work experience','Real, verifiable experience fills the most-read part of your application and gives you stories for interviews.',
  ['Structured roles in clinical, research or healthcare settings','Experience letter on completion'],'ERAS: Experiences','Work experience','With letter',74]
];

// Compact cards: icon, title, ERAS section and the two points (the pitch text in P is not shown)
$('plist').innerHTML=P.map(([k,t,,li,e])=>`<article class="pillar"><header>${ic[k]}<div><h3>${t}</h3><span>${e}</span></div></header><ul>${li.map(x=>`<li>${x}</li>`).join('')}</ul></article>`).join('');

// Tiles: [label, picture on a 64x64 grid]. Classes: w white, b blue, s sky, y yellow, r red (fills); l, lb, lw, lr (lines)
const T=[
 ['Case reports','<rect class="w" x="12" y="9" width="40" height="50" rx="5"/><rect class="b" x="23" y="4" width="18" height="10" rx="3"/><circle class="s" cx="32" cy="25" r="6"/><path class="s" d="M21 41c0-7 5-9 11-9s11 2 11 9z"/><path class="l" d="M20 47h24M20 53h15"/>'],
 ['Systematic reviews','<rect class="s" x="18" y="4" width="34" height="42" rx="4"/><rect class="w" x="10" y="11" width="34" height="44" rx="4"/><path class="l" d="M17 21h20M17 28h20M17 35h9"/><circle class="y" cx="40" cy="41" r="11"/><circle class="w" cx="40" cy="41" r="7"/><path class="ly" d="M48 49l9 9"/>'],
 ['Journal papers','<path class="w" d="M32 16C25 10 15 9 5 11v40c10-2 20-1 27 5z"/><path class="s" d="M32 16c7-6 17-7 27-5v40c-10-2-20-1-27 5z"/><path class="l" d="M11 21c5-.6 10 0 15 2M11 29c5-.6 10 0 15 2M11 37c5-.6 10 0 15 2"/><path class="lw" d="M45 40V23M38 29l7-7 7 7"/>'],
 ['Posters and talks','<rect class="w" x="20" y="5" width="40" height="30" rx="3"/><path class="b" d="M27 22h5v8h-5zM36 16h5v14h-5zM45 11h5v19h-5z"/><circle class="y" cx="13" cy="25" r="7"/><path class="s" d="M3 58V44c0-6 4-9 10-9 4 0 6 1 8 4l9-8 4 5-11 11v11z"/><path class="lw" d="M40 35v10M32 57l8-12 8 12"/>'],
 ['BLS and ACLS','<path class="r" d="M32 57S6 42 6 23C6 13 13 7 20 7c5 0 9 3 12 7 3-4 7-7 12-7 7 0 14 6 14 16 0 19-26 34-26 34z"/><path class="lw" d="M9 31h13l5-11 8 21 5-10h15"/>'],
 ['EMR training','<rect class="s" x="4" y="7" width="56" height="39" rx="5"/><rect class="w" x="9" y="12" width="46" height="29" rx="2"/><circle class="b" cx="19" cy="21" r="4.5"/><path class="b" d="M11.500 35c0-6 3-8 7.500-8s7.500 2 7.500 8z"/><path class="l" d="M33 19h16M33 26h10"/><path class="lr" d="M31 34h5l2-4 3 7 2-3h6"/><path class="s" d="M26 46h12l2 9H24z"/><path class="lw" d="M18 57h28"/>'],
 ['RCM training','<path class="w" d="M10 4h38v54l-6.300-5-6.300 5-6.400-5-6.300 5-6.300-5-6.400 5z"/><path class="l" d="M18 25h22M18 33h13M18 41h9"/><rect class="b" x="10" y="4" width="38" height="14"/><text x="29" y="14.500">RCM</text><circle class="g" cx="46" cy="39" r="13"/><text class="big" x="46" y="45.500">$</text>'],
 ['ERAS application','<rect class="w" x="10" y="4" width="40" height="56" rx="4"/><rect class="b" x="10" y="4" width="40" height="15" rx="4"/><text x="30" y="15.500">ERAS</text><path class="l" d="M25 28h17M25 37h17M25 46h9"/><path class="lb" d="M16 28l2 2 4-4M16 37l2 2 4-4M16 46l2 2 4-4"/><circle class="g" cx="47" cy="49" r="11"/><path class="lw" d="M42 49l4 4 7-8"/>']
];
$('tiles').innerHTML=T.map(([t,p])=>`<div><svg viewBox="0 0 64 64" aria-hidden="true">${p}</svg><h3>${t}</h3></div>`).join('');
$('cv').innerHTML=P.map(p=>`<div class="row"><span class="ck">✓</span><div>${p[5]}<div class="bar"><i style="width:${p[7]}%"></i></div></div><em>${p[6]}</em></div>`).join('');

const N=['Research','Conferences','BLS / ACLS','EMR / RCM','Work experience'];
$('need').innerHTML=N.map((n,i)=>`<label><input type="checkbox" id="n${i}" value="${n}">${n}</label>`).join('');

const Q=[
 ['Is the CV session really free?','Yes. The first 1:1 CV session is free, with no card and no obligation to join the program.'],
 ['When should I start building my CV?','Ideally 12–18 months before your Match season. Research takes the longest to publish, so starting early gives your papers time to come out before ERAS opens.'],
 ['Can I do this alongside Step 1 or Step 2 CK prep?','Yes. Your plan is built around your exam dates, with lighter CV work during heavy study months.'],
 ['Is publication guaranteed?','No honest program can guarantee acceptance by a journal. We guide you to well-chosen journals and help you revise until the manuscript is as strong as it can be.'],
 ['Do I have to do all five sections?','No. After the session we recommend the sections that make the biggest difference for your profile and timeline.'],
 ['Is the program online?','Research mentoring, EMR and RCM training and conference preparation run online. The BLS and ACLS workshop is hands-on; we share the venue and dates when you book.'],
 ['What happens after I book?','Our team contacts you on WhatsApp to fix a time for your CV session with a research expert.']
];
$('qlist').innerHTML=Q.map(([q,a],i)=>`<details${i?'':' open'}><summary>${q}</summary><p>${a}</p></details>`).join('');

// Batch start, 6:00 PM India time. Change this one line and every date on the page updates.
const START=new Date('2026-12-30T18:00:00+05:30');
const fmt=o=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',...o}).format(START);
const day=fmt({day:'numeric'}),mon=fmt({month:'short'}),label=`${day} ${mon} ${fmt({year:'numeric'})}`;
document.querySelectorAll('[data-batch]').forEach(e=>e.textContent=label);
document.querySelectorAll('[data-batch-long]').forEach(e=>e.textContent=`${label} (${fmt({weekday:'long'})})`);
document.querySelectorAll('[data-batch-time]').forEach(e=>e.textContent=fmt({hour:'numeric',minute:'2-digit',hour12:true})+' IST');
document.querySelectorAll('[data-batch-short]').forEach(e=>e.textContent=`${day} ${mon}`);
$('cal-m').textContent=mon.toUpperCase();
$('cal-d').textContent=day;

const pad=n=>String(n).padStart(2,'0');
const show=v=>document.querySelectorAll('[data-cd]').forEach(e=>e.textContent=v[e.dataset.cd]);
let timerId;
const tickDown=()=>{
  const left=START-Date.now();
  if(left<=0){
    show({d:'00',h:'00',m:'00',s:'00'});
    $('cdl').textContent='This batch has started. Book a session for the next one.';
    $('st-l').textContent='1:1 call';
    $('st-t').textContent='Free CV session';
    clearInterval(timerId);return;
  }
  const s=Math.floor(left/1000);
  const v={d:pad(Math.floor(s/86400)),h:pad(Math.floor(s%86400/3600)),m:pad(Math.floor(s%3600/60)),s:pad(s%60)};
  show(v);
  $('st-t').textContent=`${v.d}d ${v.h}h ${v.m}m ${v.s}s`;
};
timerId=setInterval(tickDown,1000);
tickDown();

// Every link to #register opens the form pop-up; so does arriving with #register in the URL
const modal=$('modal');
let byMouse=false;
const openForm=()=>{if(!modal.open)modal.showModal();};
document.querySelectorAll('a[href="#register"]').forEach(a=>a.addEventListener('click',e=>{e.preventDefault();byMouse=e.detail>0;openForm();}));
$('x').addEventListener('click',()=>modal.close());
// After closing, drop the focus ring that returns to the button unless the keyboard opened the form
modal.addEventListener('close',()=>{if(byMouse)document.activeElement.blur();});
modal.addEventListener('mousedown',e=>{if(e.target===modal)modal.close();});
if(location.hash==='#register')openForm();

/* Registration with WhatsApp OTP, through the nextstepsusmle.com server (same site, so plain /api paths):
     POST /api/otp/send      {phone:"+91 9876543210", channel:"whatsapp"|"sms"} -> {success, otpId}
     POST /api/otp/verify    {phone, otp, otpId, channel}                        -> {success, phoneToken}
     POST /api/contact/submit {name,email,phone,medSchool,message,type:"cv",phoneToken,...utm}
   The server saves the lead in TeleCRM and registers it into the CV Webinar Zoom meeting:
   Zoom emails the personal join link and the TeleCRM workflow sends it on WhatsApp.
   Anywhere other than nextstepsusmle.com (a preview, a local file), or with #demo in the address,
   the form runs in preview mode: nothing is sent and the code 123456 works. SMS is offered for +91 numbers only. */
const DEMO=!/(^|\.)nextstepsusmle\.com$/.test(location.hostname)||location.hash==='#demo';
if(location.hash==='#demo')openForm();
const val=id=>$(id).value.trim();
const step=id=>['fields','otp','ok'].forEach(k=>$(k).hidden=k!==id);
let lead=null,wait,otpId='',channel='whatsapp';
const OOPS='Something went wrong. Please try again in a minute.';
const api=async(path,body)=>{
  if(DEMO){await new Promise(r=>setTimeout(r,500));
    if(path==='/otp/verify')return body.otp==='123456'?{success:true,phoneToken:'demo'}:{success:false,error:'That code is not right. Please check and try again.'};
    return {success:true,otpId:'demo'};}
  try{const r=await fetch('/api'+path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const d=await r.json().catch(()=>({}));return r.ok?{success:true,...d}:{success:false,...d,error:d.error||d.message||OOPS};}
  catch{return {success:false,error:'Could not connect. Please check your internet and try again.'};}
};
// utm_* and click ids from the ad that brought the visitor, so TeleCRM shows the lead's source
const utm=()=>{const o={};new URLSearchParams(location.search).forEach((v,k)=>{if(/^utm_|^(gclid|fbclid|wbraid|gbraid)$/.test(k))o[k]=v.slice(0,200);});return o;};
const isIndia=()=>lead&&lead.phone.startsWith('+91 ');
const busy=(btn,on,text)=>{btn.disabled=on;btn.textContent=text;};
const cooldown=(sec=30)=>{let n=Math.ceil(sec);const b=$('rs');b.disabled=true;clearInterval(wait);
  const t=()=>{b.textContent=n>0?`Resend in ${n}s`:'Resend code';if(n--<=0){b.disabled=false;clearInterval(wait);}};t();wait=setInterval(t,1000);};
const showChannel=()=>{
  $('otp-via').textContent=channel==='sms'?'by SMS':'on WhatsApp';
  $('sms').textContent=channel==='sms'?'Send on WhatsApp instead':'Send via SMS instead';
  $('sms').hidden=!isIndia();
};
// Saves the lead. phoneToken is the server's proof that the number was verified.
const submitLead=async phoneToken=>{
  const r=await api('/contact/submit',{name:lead.name,email:lead.email,phone:lead.phone,medSchool:lead.medSchool,
    message:`Free CV session request. Needs: ${lead.needs}`,type:'cv',phoneToken,...utm()});
  if(!r.success)return r.error||OOPS;
  $('ok-when').textContent=`${fmt({weekday:'long'})}, ${label}`;
  $('ok-em').textContent=lead.email;
  $('ok-ph').textContent=lead.phone;
  $('form').reset();clearBoxes();
  step('ok');
  return '';
};
// Sends a code on the current channel. Returns true when the OTP screen should show.
const sendCode=async btn=>{
  const err=$('fields').hidden?$('er2'):$('er');
  const old=btn.textContent;busy(btn,true,'Sending code…');
  const r=await api('/otp/send',{phone:lead.phone,channel});
  busy(btn,false,old);
  if(r.success){otpId=r.otpId||'';return true;}
  // The whole WhatsApp channel is down and a non-Indian number has no SMS: the server takes the lead unverified
  if(r.whatsappUnavailable&&!isIndia()){const m=await submitLead('');if(m)err.textContent=m;return false;}
  if(r.retryAfterMs){err.textContent=r.error||'Please wait a little before asking for a new code.';return false;}
  if(r.fallbackSms&&isIndia()&&channel==='whatsapp'){channel='sms';return sendCode(btn);}
  err.textContent=r.error||'Could not send the code. Please try again.';
  return false;
};

$('form').addEventListener('submit',async e=>{
  e.preventDefault();
  const ph=val('ph').replace(/\D/g,'');
  const cc=val('cc').split(' ')[1];
  let m='';
  if(!val('nm'))m='Please enter your name.';
  else if(!/^\S+@\S+\.\S+$/.test(val('em')))m='Please enter a valid email.';
  else if(cc==='+91'&&!/^[6-9]\d{9}$/.test(ph))m='Please enter a valid 10-digit WhatsApp number.';
  else if(ph.length<7)m='Please enter your WhatsApp number.';
  else if(!val('ms'))m='Please enter your medical school.';
  $('er').textContent=m;if(m)return;
  const needs=[...document.querySelectorAll('#need input:checked')].map(x=>x.value).join(', ')||'Not sure yet';
  lead={name:val('nm'),email:val('em'),phone:`${cc} ${ph}`,medSchool:val('ms'),needs};
  channel='whatsapp';
  if(!await sendCode(e.submitter||$('form').querySelector('[type=submit]')))return;
  $('otp-to').textContent=lead.phone;
  $('demo').hidden=!DEMO;
  clearBoxes();$('er2').textContent='';showChannel();
  step('otp');cooldown();boxes[0].focus();
});
// Six code boxes: typing moves forward, Backspace moves back, a pasted or autofilled code fills them all
const boxes=[...document.querySelectorAll('#boxes input')];
let checking=false;
const clearBoxes=()=>boxes.forEach(b=>b.value='');
const fill=(digits,from)=>{[...digits].slice(0,6-from).forEach((d,i)=>boxes[from+i].value=d);
  const next=boxes.find(b=>!b.value);(next||boxes[5]).focus();if(!next)verify();};
boxes.forEach((b,i)=>{
  b.addEventListener('input',()=>{const d=b.value.replace(/\D/g,'');b.value='';$('er2').textContent='';if(d)fill(d,i);});
  b.addEventListener('keydown',e=>{
    if(e.key==='Backspace'&&!b.value&&i>0){e.preventDefault();boxes[i-1].value='';boxes[i-1].focus();}
    else if(e.key==='ArrowLeft'&&i>0)boxes[i-1].focus();
    else if(e.key==='ArrowRight'&&i<5)boxes[i+1].focus();
    else if(e.key==='Enter'){e.preventDefault();verify();}
  });
  b.addEventListener('paste',e=>{e.preventDefault();const d=(e.clipboardData.getData('text')||'').replace(/\D/g,'');if(d)fill(d,0);});
  b.addEventListener('focus',()=>b.select());
});
const verify=async()=>{
  if(checking)return;
  const code=boxes.map(b=>b.value).join('');
  if(code.length!==6){$('er2').textContent='Please enter the 6-digit code.';return;}
  checking=true;$('er2').textContent='';$('chk').hidden=false;boxes.forEach(b=>b.disabled=true);
  const r=await api('/otp/verify',{phone:lead.phone,otp:code,otpId,channel});
  const m=r.success?await submitLead(r.phoneToken):(r.error||'That code is not right. Please try again.');
  checking=false;$('chk').hidden=true;boxes.forEach(b=>b.disabled=false);
  if(m){$('er2').textContent=m;if(!r.success){clearBoxes();boxes[0].focus();}}
};
$('rs').addEventListener('click',async()=>{$('er2').textContent='';if(await sendCode($('rs'))){clearBoxes();showChannel();cooldown();boxes[0].focus();}});
$('sms').addEventListener('click',async()=>{
  const prev=channel;channel=channel==='sms'?'whatsapp':'sms';$('er2').textContent='';
  if(await sendCode($('sms'))){clearBoxes();showChannel();cooldown();boxes[0].focus();}else{channel=prev;showChannel();}
});
$('chg').addEventListener('click',()=>{step('fields');$('ph').focus();});
$('back').addEventListener('click',()=>modal.close());
// After a booking, the next open starts again at the form
modal.addEventListener('close',()=>{if(!$('ok').hidden)step('fields');});
// Google Calendar link for a 1-hour session at START
const z=d=>d.toISOString().replace(/[-:]|\.\d{3}/g,'');
$('gcal').href='https://calendar.google.com/calendar/render?action=TEMPLATE&text='+encodeURIComponent('Free CV session - Next Steps USMLE')
  +'&dates='+z(START)+'/'+z(new Date(+START+36e5))+'&details='+encodeURIComponent('Your Zoom link has been sent to your email and WhatsApp.');
}
