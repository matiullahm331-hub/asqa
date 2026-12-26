'use strict';
const A = window.Android;
const INITIAL_USER = 'Textile';
const RECORD_F = [['asqa_code','ASQA کوډ *'],['solar_date','لمریزه نېټه (۱۴۰۵/۱۰/۰۵) *'],['organization','شرکت / اداره'],
  ['bank_number','د بانک شمېره'],['bank_fee','د فیس اندازه'],['tanker_number','د ټانکر شمېره'],['notes','یادښت']];
const SAMPLE_F = [['sample_name','د نمونې نوم *'],['sample_code','د نمونې کوډ'],['product','محصول'],
  ['sample_type','د نمونې ډول'],['date_received','د رسېدو نېټه'],['details','تفصیل']];

let db, user = null, stack = [];
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => A.randomHex(16);
const now = () => new Date().toISOString().slice(0,19).replace('T',' ');
const latin = v => String(v ?? '').replace(/[۰-۹]/g, d => d.charCodeAt(0)-1776).replace(/[٠-٩]/g, d => d.charCodeAt(0)-1632);

function toast(t){ const m=$('#msg'); m.textContent=t; m.style.display='block'; clearTimeout(toast.t); toast.t=setTimeout(()=>m.style.display='none',4000); }
class Bad extends Error {}
let busy=false;
function guard(fn){ return async (...a) => { if (busy) return; busy=true; try { await fn(...a); } catch(e){ toast(e instanceof Bad ? e.message : 'ناڅاپي تېروتنه: '+e.message); } finally { busy=false; } }; }

/* ---------- ذخیره ---------- */
async function load(){
  const raw = await A.load();
  if (raw) return JSON.parse(raw);
  return {app:'ASQA-mobile', records:[], history:[], users:[]};
}
/* بدلون یوازې هغه وخت منل کېږي چې فایل ته ولیکل شي */
async function commit(change){
  const copy = JSON.parse(JSON.stringify(db));
  change(copy);
  if (!await A.save(JSON.stringify(copy))) throw new Bad('ذخیره ناکامه شوه. د موبایل ځای وګورئ.');
  db = copy;
}
function log(d, action, details, recordId){
  d.history.push({time:now(), user:user ? user.username : '-', action, details:details||'', recordId:recordId||''});
}
function need(...roles){
  const u = db.users.find(x => user && x.id===user.id && x.active);
  if (!u || !roles.includes(u.role)) throw new Bad('تاسو د دې کار اجازه نه لرئ.');
}

/* ---------- نېټه ---------- */
function normDate(v){
  const m = latin(v).trim().match(/^(\d{4})[\/\-.](\d{1,2})[\/\-.](\d{1,2})$/);
  if (m){
    const [y,mo,d] = m.slice(1).map(Number);
    const leap = [1,5,9,13,17,22,26,30].includes(y%33);
    if (y>=1300 && y<=1500 && mo>=1 && mo<=12 && d>=1 && d <= (mo<=6?31: mo<=11||leap?30:29))
      return `${y}/${String(mo).padStart(2,'0')}/${String(d).padStart(2,'0')}`;
  }
  throw new Bad('سمه لمریزه نېټه ولیکئ (YYYY/MM/DD).');
}

function todaySolar(){
  const p = new Intl.DateTimeFormat('en-US-u-ca-persian', {year:'numeric', month:'2-digit', day:'2-digit'}).formatToParts(new Date());
  const g = t => p.find(x=>x.type===t).value;
  return `${g('year')}/${g('month')}/${g('day')}`;
}

/* ---------- پاڼې ---------- */
function go(fn){ stack.push(fn); render(); }
function replace(fn){ stack[stack.length-1]=fn; render(); }
function render(){ window.scrollTo(0,0); $('#back').hidden = stack.length<2; stack[stack.length-1](); }
function back(){ if (stack.length<2) return false; stack.pop(); render(); return true; }
function home_(){ stack=[home]; render(); }
function page(title, html){ $('#title').textContent=title; $('#main').innerHTML=html; }
function on(sel, fn, ev='click'){ document.querySelectorAll(sel).forEach(e => e.addEventListener(ev, guard(()=>fn(e)))); }
const field = (k,l,v,type='text') => `<label for="f_${k}">${l}</label><input id="f_${k}" type="${type}" value="${esc(v)}">`;
const read = fields => Object.fromEntries(fields.map(([k]) => [k, $('#f_'+k).value.trim()]));

/* ---------- ننوتل ---------- */
function setupPage(){
  stack=[setupPage]; $('#back').hidden=true;
  page('ASQA — لومړی تنظیم', `<div class="card"><p class="muted">د مدیر حساب جوړ کړئ. رمز مو په یاد وساتئ.</p>
    ${field('u','Username',INITIAL_USER)}${field('p','رمز (۸+ توري)','','password')}${field('a','رمز بیا','','password')}
    <button class="wide" id="ok">جوړول</button><button class="alt wide" id="imp">له Backup څخه راوړل</button></div>`);
  on('#imp', ()=>A.importFile());
  on('#ok', async () => {
    const name=$('#f_u').value.trim(), pw=$('#f_p').value;
    if (!name) throw new Bad('Username اړین دی.');
    if (pw!==$('#f_a').value) throw new Bad('رمزونه برابر نه دي.');
    const p=await newPassword(pw,false);
    await commit(d=>{ d.users.push({id:uid(), username:name, role:'admin', active:true, ...p}); log(d,'SETUP',name); });
    loginPage();
  });
}
function loginPage(){
  if (!db.users.length) return setupPage();
  stack=[loginPage]; $('#back').hidden=true;
  page('ASQA — ننوتل', `<div class="card"><p class="muted">SHER KHAN BANDAR<br>Textile, Leather and Paper Laboratory</p>
    ${field('u','Username',INITIAL_USER)}${field('p','رمز','','password')}<button class="wide" id="ok">ننوتل</button></div>`);
  on('#ok', async () => {
    const name=$('#f_u').value.trim().toLowerCase(), pw=$('#f_p').value;
    const u = db.users.find(x => x.username.toLowerCase()===name && x.active);
    if (!u) throw new Bad('Username یا رمز ناسم دی.');
    if (u.lockedUntil > Date.now()) throw new Bad('حساب بند دی. ۵ دقیقې وروسته بیا هڅه وکړئ.');
    const good = await A.pbkdf2(pw, u.salt) === u.hash;
    await commit(d => { const x=d.users.find(y=>y.id===u.id);
      if (good){ x.failed=0; x.lockedUntil=0; }
      else if (++x.failed>=5){ x.failed=0; x.lockedUntil=Date.now()+300000; } });
    if (!good) throw new Bad('Username یا رمز ناسم دی.');
    user = {id:u.id, username:u.username, role:u.role};
    if (u.mustChange) { stack=[()=>passwordPage(true)]; render(); } else home_();
  });
}
async function newPassword(pw, must){
  if (pw.length<8) throw new Bad('رمز باید لږ تر لږه ۸ توري ولري.');
  const salt=A.randomHex(16);
  return {salt, hash:await A.pbkdf2(pw,salt), mustChange:must, failed:0, lockedUntil:0};
}
function passwordPage(forced){
  page('د رمز بدلول', `<div class="card">${field('o','اوسنی رمز','','password')}${field('n','نوی رمز (۸+ توري)','','password')}
    ${field('a','نوی رمز بیا','','password')}<button class="wide" id="ok">بدلول</button></div>`);
  on('#ok', async () => {
    const o=$('#f_o').value, n=$('#f_n').value;
    const u=db.users.find(x=>x.id===user.id);
    if (await A.pbkdf2(o,u.salt)!==u.hash) throw new Bad('اوسنی رمز ناسم دی.');
    if (n!==$('#f_a').value) throw new Bad('نوي رمزونه برابر نه دي.');
    if (n===o) throw new Bad('نوی رمز باید توپیر ولري.');
    const p=await newPassword(n,false);
    await commit(d => { Object.assign(d.users.find(x=>x.id===user.id), p); log(d,'PASSWORD_CHANGE'); });
    toast('رمز بدل شو.');
    forced ? home_() : back();
  });
}

/* ---------- کور ---------- */
let filter = {term:'', result:'', year:''};
function home(){
  const edit = user.role!=='viewer', admin = user.role==='admin';
  page('ریکارډونه', `${edit?'<button class="wide" id="new">+ نوی ریکارډ</button>':''}
    <div class="card"><input id="term" placeholder="لټون: کوډ، شرکت، نمونه…" value="${esc(filter.term)}">
    <div class="row" style="margin-top:8px"><select id="res"><option value="">ټولې پایلې</option>
    ${['Pending','Positive','Negative'].map(r=>`<option ${filter.result===r?'selected':''}>${r}</option>`).join('')}</select>
    <input id="year" inputmode="numeric" placeholder="کال" value="${esc(filter.year)}"></div></div>
    <div id="totals"></div><div id="list"></div>
    <div class="card"><div class="menu">
      <button class="alt" id="rep">کلنی راپور</button><button class="alt" id="bak">Backup</button>
      <button class="alt" id="pw">رمز بدلول</button>
      ${admin?'<button class="alt" id="usr">کارکوونکي</button><button class="alt" id="all">فعالیتونه</button><button class="alt" id="rst">Restore</button><button class="alt" id="pc">له کمپیوټر راوړل (.db)</button>':''}
      <button class="alt" id="out">وتل</button></div>
      <p class="muted">${esc(user.username)} | ${user.role}</p></div>`);
  const years={};
  for (const r of db.records.filter(r=>!r.deleted)) for (const s of r.samples){
    const o=years[r.solar_date.slice(0,4)||'بې نېټې'] ??= {Positive:0,Negative:0,Pending:0}; o[s.result]++; }
  $('#totals').innerHTML = Object.keys(years).length ? `<div class="card"><table><tr><th>کال</th><th>مثبت</th><th>منفي</th></tr>
    ${Object.keys(years).sort().reverse().map(k=>`<tr><td>${esc(k)}</td><td>${years[k].Positive}</td><td>${years[k].Negative}</td></tr>`).join('')}</table></div>` : '';
  const list = () => {
    const t=latin(filter.term).toLowerCase(), y=latin(filter.year).trim();
    const rows = db.records.filter(r => !r.deleted
      && (!t || [r.asqa_code,r.solar_date,r.organization,r.notes,...r.samples.flatMap(s=>[s.sample_name,s.sample_code,s.product])].some(v=>latin(v).toLowerCase().includes(t)))
      && (!filter.result || r.samples.some(s=>s.result===filter.result))
      && (!y || r.solar_date.startsWith(y))).reverse();
    $('#list').innerHTML = rows.length ? rows.slice(0,200).map(r => `<div class="card rec" data-id="${r.id}">
      <b>${esc(r.asqa_code)}</b> <span class="muted">${esc(r.solar_date)}</span><div>${esc(r.organization)}</div>
      ${r.samples.map(s=>`<div class="muted">${esc(s.sample_name)} <span class="tag ${s.result}">${s.result}</span></div>`).join('')}</div>`).join('')
      : '<p class="muted">هېڅ ریکارډ نشته.</p>';
    on('.rec', e => go(()=>recordPage(e.dataset.id)));
  };
  list();
  for (const [id,k] of [['#term','term'],['#year','year'],['#res','result']]) on(id, e=>{filter[k]=e.value; list();}, 'input');
  on('#new', ()=>go(()=>newRecord()));
  on('#rep', ()=>go(report));
  on('#pw', ()=>go(()=>passwordPage(false)));
  on('#usr', ()=>go(usersPage));
  on('#all', ()=>{ need('admin'); go(()=>page('فعالیتونه', historyHtml(db.history.slice(-500)))); });
  on('#bak', async ()=>{ await commit(d=>log(d,'BACKUP')); A.exportFile(`ASQA_backup_${new Date().toISOString().slice(0,19).replace(/\D/g,'')}.json`, JSON.stringify(db)); });
  on('#rst', ()=>{ need('admin'); if (confirm('اوسني معلومات به د Backup په معلوماتو بدل شي. دوام؟')) A.importFile(); });
  on('#pc', ()=>{ need('admin'); A.importPC(); });
  on('#out', ()=>{ user=null; loginPage(); });
}

window.onImport = guard(async text => {
  if (db.users.length) need('admin');
  let d; try { d=JSON.parse(text); } catch(e){ throw new Bad('فایل خراب دی.'); }
  const ok = d && d.app==='ASQA-mobile' && Array.isArray(d.records) && Array.isArray(d.history) && Array.isArray(d.users)
    && d.users.some(u=>u.role==='admin'&&u.active) && d.records.every(r=>Array.isArray(r.samples));
  if (!ok) throw new Bad('دا د ASQA موبایل Backup نه دی.');
  if (!await A.save(JSON.stringify(d))) throw new Bad('Restore ناکام شو.');
  db=d; user=null; loginPage(); toast('Restore بشپړ شو. بیا ننوځئ.');
});

/* د کمپیوټر پروګرام Backup: کمپیوټر ریکارډونه تازه کېږي، د موبایل خپل ریکارډونه پاتې کېږي */
window.onPC = guard(async rows => {
  need('admin');
  if (!confirm(`${rows.length} ریکارډونه له کمپیوټر څخه راشي؟ د پخوا راوړل شوو ریکارډونو سمونونه به د کمپیوټر په معلوماتو بدل شي.`)) return;
  await commit(d => {
    const old = new Map(d.records.filter(r=>r.pc).map(r=>[r.asqa_code, r]));
    const fresh = rows.map(x => {
      const o = old.get(x.code), left = o ? o.samples.slice() : [];
      const samples = x.samples.map(s => {
        const i = left.findIndex(p=>p.sample_name===s.name && p.sample_code===s.code);
        const p = i<0 ? null : left.splice(i,1)[0];
        return {sample_name:s.name, sample_code:s.code, product:s.product||p?.product||'', sample_type:s.kind||p?.sample_type||'',
          date_received:p?.date_received||'', details:p?.details||'', id:p?.id||uid(), result:s.result, versions:p?.versions||[]};
      });
      samples.push(...left.filter(p=>p.versions.length));
      return {organization:'', bank_number:'', bank_fee:'', tanker_number:'', ...o, id:o?.id||uid(), pc:true, asqa_code:x.code,
        solar_date:x.date, notes:x.info, samples, deleted:o?.deleted||false, createdBy:'PC'};
    });
    const codes = new Set(rows.map(x=>x.code));
    d.records = d.records.filter(r=>!r.pc || !codes.has(r.asqa_code)).concat(fresh);
    log(d,'IMPORT_PC',`${rows.length} record(s)`);
  });
  toast(`${rows.length} ریکارډونه راغلل.`);
  render();
});

/* ---------- ریکارډ ---------- */
function newRecord(){
  let samples = 1;
  const block = i => `<fieldset data-i="${i}"><legend>نمونه ${i+1}</legend>${SAMPLE_F.map(([k,l])=>field(k+i,l,k==='date_received'?todaySolar():'')).join('')}</fieldset>`;
  page('نوی ریکارډ', `<div class="card">${RECORD_F.map(([k,l])=>field(k,l,k==='solar_date'?todaySolar():'')).join('')}<div id="samples">${block(0)}</div>
    <button class="alt wide" id="more">+ بله نمونه</button><button class="wide" id="ok">ریکارډ ثبتول</button></div>`);
  on('#more', ()=>$('#samples').insertAdjacentHTML('beforeend', block(samples++)));
  on('#ok', async () => {
    need('admin','staff');
    const r=read(RECORD_F);
    if (!r.asqa_code) throw new Bad('ASQA کوډ اړین دی.');
    r.solar_date=normDate(r.solar_date);
    const list=[];
    for (let i=0;i<samples;i++){
      const s=Object.fromEntries(SAMPLE_F.map(([k])=>[k,$('#f_'+k+i).value.trim()]));
      if (!Object.entries(s).some(([k,v])=>v && k!=='date_received')) continue;
      if (!s.sample_name) throw new Bad('د هرې نمونې نوم اړین دی.');
      list.push({...s, id:uid(), result:'Pending', versions:[]});
    }
    if (!list.length) throw new Bad('لږ تر لږه یوه نمونه اضافه کړئ.');
    const id=uid();
    await commit(d => { d.records.push({...r,id,samples:list,deleted:false,createdBy:user.username});
      log(d,'CREATE',`${r.asqa_code}: ${list.length} sample(s)`,id); });
    toast('ریکارډ ثبت شو.');
    replace(()=>recordPage(id));
  });
}
const findR = (d,id) => d.records.find(r=>r.id===id);
const findS = (d,rid,sid) => findR(d,rid).samples.find(s=>s.id===sid);
const historyHtml = rows => rows.slice().reverse().map(h=>`<div class="card"><b>${esc(h.action)}</b> — ${esc(h.user)}
  <div class="muted">${esc(h.time)} UTC</div><div class="muted">${esc(h.details)}</div></div>`).join('') || '<p class="muted">تش</p>';

function recordPage(rid){
  const r=findR(db,rid), edit=user.role!=='viewer';
  page(r.asqa_code, `<div class="card">${RECORD_F.map(([k,l])=>r[k]?`<div><span class="muted">${l.replace(/\*|\(.*\)/g,'')}:</span> ${esc(r[k])}</div>`:'').join('')}
    ${edit?'<button class="alt" id="edr">ریکارډ سمول</button>':''} ${user.role==='admin'?'<button class="red" id="del">حذف</button>':''}</div>
    ${r.samples.map(s=>`<div class="card"><b>${esc(s.sample_name)}</b> <span class="tag ${s.result}">${s.result}</span>
      <div class="muted">${esc([s.sample_code,s.product,s.sample_type,s.date_received,s.details].filter(Boolean).join(' | '))}</div>
      <div class="row">${edit?`<button data-res="${s.id}">ریزلت ${s.versions.length?'سمول':'لیکل'}</button><button class="alt" data-eds="${s.id}">نمونه سمول</button>`:''}</div>
      ${s.versions.map((v,i)=>`<div class="row"><button class="alt" data-view="${s.id}:${i}">v${i+1} — ${v.data.result} — کتل / چاپ</button></div>`).reverse().join('')}</div>`).join('')}
    ${edit?'<button class="alt wide" id="ads">+ نمونه</button>':''}
    <button class="alt wide" id="his">تاریخچه</button>`);
  on('#edr', ()=>go(()=>editPage('ریکارډ سمول', RECORD_F, r, async data=>{
    if (!data.asqa_code) throw new Bad('ASQA کوډ اړین دی.');
    data.solar_date=normDate(data.solar_date);
    await commit(d=>{ const x=findR(d,rid); log(d,'EDIT',diff(x,data),rid); Object.assign(x,data); });
  })));
  const sampleForm = (title, s, apply) => go(()=>editPage(title, SAMPLE_F, s, async data=>{
    if (!data.sample_name) throw new Bad('د نمونې نوم اړین دی.'); await apply(data); }));
  on('[data-eds]', e=>{ const sid=e.dataset.eds; sampleForm('نمونه سمول', findS(db,rid,sid), async data=>
    await commit(d=>{ const x=findS(d,rid,sid); log(d,'EDIT',diff(x,data),rid); Object.assign(x,data); })); });
  on('#ads', ()=>sampleForm('نوې نمونه', {date_received:todaySolar()}, async data=>await commit(d=>{
    findR(d,rid).samples.push({...data,id:uid(),result:'Pending',versions:[]}); log(d,'SAMPLE_ADD',data.sample_name,rid); })));
  on('#del', async ()=>{ need('admin'); if (!confirm('ریکارډ حذف شي؟')) return;
    await commit(d=>{ findR(d,rid).deleted=true; log(d,'SOFT_DELETE',r.asqa_code,rid); }); back(); });
  on('#his', ()=>go(()=>page('تاریخچه', historyHtml(db.history.filter(h=>h.recordId===rid)))));
  on('[data-res]', e=>go(()=>resultPage(rid,e.dataset.res)));
  on('[data-view]', e=>{ const [sid,i]=e.dataset.view.split(':'); go(()=>viewPage(rid,sid,+i)); });
}
const diff = (old,data) => Object.keys(data).filter(k=>(old[k]||'')!==data[k]).map(k=>`${k}: «${old[k]||''}» → «${data[k]}»`).join('; ');
function editPage(title, fields, values, save){
  page(title, `<div class="card">${fields.map(([k,l])=>field(k,l,values[k])).join('')}<button class="wide" id="ok">ثبتول</button></div>`);
  on('#ok', async ()=>{ need('admin','staff'); await save(read(fields)); toast('ثبت شو.'); back(); });
}

/* ---------- ریزلت ---------- */
const TEST_F = [['spec','Specifications'],['unit','Unit'],['method','Test Method'],['value','Test Result']];
function resultPage(rid,sid){
  const s=findS(db,rid,sid), base=s.versions.length, last=base ? s.versions[base-1].data : null;
  const testBlock = t => `<fieldset class="test">${TEST_F.map(([k,l])=>`<label>${l}</label><input dir="auto" data-k="${k}" value="${esc(t[k])}">`).join('')}
    <button class="red rm">دا ازموینه لرې کړه</button></fieldset>`;
  page('ریزلت — '+s.sample_name, `<div class="card"><div id="tests">${(last?last.tests:[{}]).map(testBlock).join('')}</div>
    <button class="alt wide" id="more">+ ازموینه</button>
    <label>Conclusion</label><textarea id="f_con" dir="auto">${esc(last?.conclusion)}</textarea>
    <label>Result</label><select id="f_result"><option value="">— وټاکئ —</option>${['Positive','Negative'].map(x=>`<option ${last?.result===x?'selected':''}>${x}</option>`).join('')}</select>
    ${field('date_reported','Date Reported',last?.date_reported)}${field('number_date','Number / Date',last?.number_date)}
    ${field('tested_by','Tested by',last?.tested_by||'Lab Technicians')}${field('approved_by','Approved by',last?.approved_by||'Lab Director')}
    <button class="wide" id="ok">ریزلت ثبتول</button></div>`);
  const bindRemove = () => document.querySelectorAll('.rm').forEach(b => b.onclick = () => b.parentElement.remove());
  bindRemove();
  on('#more', ()=>{ $('#tests').insertAdjacentHTML('beforeend', testBlock({})); bindRemove(); });
  on('#ok', async ()=>{
    need('admin','staff');
    const tests=[...document.querySelectorAll('.test')].map(f=>Object.fromEntries(TEST_F.map(([k])=>[k,f.querySelector(`[data-k=${k}]`).value.trim()])))
      .filter(t=>Object.values(t).some(Boolean));
    const result=$('#f_result').value;
    if (!result) throw new Bad('Result (Positive یا Negative) وټاکئ.');
    if (!tests.some(t=>t.spec&&t.value)) throw new Bad('لږ تر لږه یوه ازموینه له Specification او Test Result سره ولیکئ.');
    const r=findR(db,rid);
    /* د چاپ معلومات له نسخې سره کنګل کېږي */
    const data={tests, result, conclusion:$('#f_con').value.trim(), ...read([['date_reported'],['number_date'],['tested_by'],['approved_by']]),
      info:{organization:r.organization, bank_number:r.bank_number, bank_fee:r.bank_fee, tanker_number:r.tanker_number, asqa_code:r.asqa_code,
        product:s.product, sample_name:s.sample_name, sample_type:s.sample_type, date_received:s.date_received, sample_code:s.sample_code}};
    if (last && JSON.stringify(last)===JSON.stringify(data)) throw new Bad('هېڅ بدلون ونه موندل شو.');
    await commit(d=>{ const x=findS(d,rid,sid);
      if (x.versions.length!==base) throw new Bad('نوې نسخه مخکې ثبت شوې. پاڼه بیا خلاصه کړئ.');
      x.versions.push({data, by:user.username, at:now()}); x.result=result;
      log(d,'RESULT_UPLOAD',`${x.sample_name}: v${base+1} (${result})`,rid); });
    toast(`ریزلت د v${base+1} په توګه خوندي شو.`);
    back();
  });
}
function reportHtml(v){
  const d=v.data, i=d.info;
  const cell=(l,x)=>`<th class="l">${l}</th><td dir="auto">${esc(x)}</td>`;
  const pairs=[['Name of Organization / Company',i.organization,'Number / Date',d.number_date],['Product',i.product,'Number of Bank',i.bank_number],
    ['Sample Name',i.sample_name,'Fee of Analysis',i.bank_fee],['Sample Type',i.sample_type,'Number of Tanker',i.tanker_number],
    ['Date Received',i.date_received,'ASQA Code Number',i.asqa_code],['Date Reported',d.date_reported,'Sample Code Number',i.sample_code]];
  return `<div dir="ltr" class="rpt"><style>.rpt{font-family:Arial,sans-serif;color:#000;background:#fff;font-size:11px}
    .rpt h3,.rpt p{text-align:center;margin:3px 0}.rpt table{width:100%;border-collapse:collapse;margin-top:10px;table-layout:fixed}
    .rpt td,.rpt th{border:1px solid #000;padding:5px;word-wrap:break-word;text-align:center}.rpt .l{background:#ededed;text-align:left}
    .rpt tr{page-break-inside:avoid}</style>
    <h3 style="font-size:17px">SHER KHAN BANDAR</h3><p><b>STANDARDS AND QUALITY DIRECTORATE</b></p><p><b>TEXTILE, LEATHER AND PAPER LABORATORY</b></p>
    <p><b>POSITIVE &amp; NEGATIVE RESULTS — TEST REPORT</b></p>
    <table>${pairs.map(p=>`<tr>${cell(p[0],p[1])}${cell(p[2],p[3])}</tr>`).join('')}</table>
    <p style="margin-top:12px"><b>TEST RESULTS</b></p>
    <table><thead><tr>${TEST_F.map(([,l])=>`<th class="l">${l}</th>`).join('')}</tr></thead>
    ${d.tests.map(t=>`<tr>${TEST_F.map(([k])=>`<td dir="auto">${esc(t[k])}</td>`).join('')}</tr>`).join('')}</table>
    <table><tr><th class="l" style="width:25%">Conclusion</th><td dir="auto" style="height:50px;white-space:pre-wrap">${esc(d.conclusion)}</td></tr>
    <tr><th class="l">Result (Positive / Negative)</th><td><b>${d.result}</b></td></tr></table>
    <table><tr><th class="l">Tested by</th><th class="l">Approved by</th></tr><tr><td dir="auto">${esc(d.tested_by)}</td><td dir="auto">${esc(d.approved_by)}</td></tr>
    <tr><td style="height:45px;text-align:left;vertical-align:top">Signature:</td><td style="text-align:left;vertical-align:top">Signature:</td></tr></table></div>`;
}
function viewPage(rid,sid,i){
  const v=findS(db,rid,sid).versions[i];
  page(`ریزلت v${i+1}`, `<button class="wide" id="pr">چاپ / PDF</button><p class="muted">${esc(v.by)} — ${v.at} UTC</p><div class="card">${reportHtml(v)}</div>`);
  on('#pr', ()=>A.print(`<!DOCTYPE html><meta charset="utf-8">${reportHtml(v)}`, `ASQA_${v.data.info.asqa_code}_v${i+1}`.replace(/[^\p{L}\p{N}_-]+/gu,'-')));
}

/* ---------- راپور او کارکوونکي ---------- */
function report(){
  const y={};
  for (const r of db.records.filter(r=>!r.deleted)){
    const o=y[r.solar_date.slice(0,4)] ??= {r:0,s:0,Positive:0,Negative:0,Pending:0};
    o.r++; for (const s of r.samples){ o.s++; o[s.result]++; }
  }
  page('کلنی راپور', Object.keys(y).sort().reverse().map(k=>`<div class="card"><h2>${k}</h2>ریکارډونه: ${y[k].r} — نمونې: ${y[k].s}<br>
    <span class="tag Positive">Positive ${y[k].Positive}</span><span class="tag Negative">Negative ${y[k].Negative}</span><span class="tag Pending">Pending ${y[k].Pending}</span></div>`).join('')||'<p class="muted">تش</p>');
}
const ROLES=['staff','viewer','admin'];
function usersPage(){
  need('admin');
  page('کارکوونکي', db.users.map(u=>`<div class="card" data-u="${u.id}"><b>${esc(u.username)}</b>
    <label>رول</label><select class="role">${ROLES.map(r=>`<option ${u.role===r?'selected':''}>${r}</option>`).join('')}</select>
    <label><input type="checkbox" class="act" style="width:auto" ${u.active?'checked':''}> فعال</label>
    <label>نوی لنډمهالی رمز (اختیاري)</label><input type="password" class="rp"><button class="save">ثبتول</button></div>`).join('')
    + `<div class="card"><h2>نوی کارن</h2>${field('nu','Username','')}${field('np','لنډمهالی رمز (۸+)','','password')}
    <label>رول</label><select id="f_nr">${ROLES.map(r=>`<option>${r}</option>`).join('')}</select><button class="wide" id="add">اضافه کول</button></div>`);
  on('.save', async b=>{
    need('admin');
    const c=b.parentElement, id=c.dataset.u, role=c.querySelector('.role').value, active=c.querySelector('.act').checked, pw=c.querySelector('.rp').value;
    const p=pw ? await newPassword(pw,true) : null;
    await commit(d=>{ const u=d.users.find(x=>x.id===id); u.role=role; u.active=active;
      if (!d.users.some(x=>x.role==='admin'&&x.active)) throw new Bad('وروستی فعال مدیر نه شي بدلېدای.');
      if (p) Object.assign(u,p);
      log(d,'USER_UPDATE',`${u.username}: role=${role}, active=${active}`); });
    toast('ثبت شو.');
    if (id===user.id){ user=null; loginPage(); } else render();
  });
  on('#add', async ()=>{
    need('admin');
    const name=$('#f_nu').value.trim(), pw=$('#f_np').value, role=$('#f_nr').value;
    if (!name) throw new Bad('Username اړین دی.');
    const p=await newPassword(pw,true);
    await commit(d=>{ if (d.users.some(x=>x.username.toLowerCase()===name.toLowerCase())) throw new Bad('دا Username مخکې شته.');
      const u={id:uid(), username:name, role, active:true, ...p}; d.users.push(u); log(d,'USER_ADD',`${name} (${role})`); });
    toast('کارن اضافه شو.'); render();
  });
}

$('#back').addEventListener('click', back);
load().then(d=>{ db=d; loginPage(); })
  .catch(()=>page('تېروتنه', '<div class="card">معلومات ونه لوستل شول. اپ او د Safari معلومات مه پاکوئ.</div>'));
