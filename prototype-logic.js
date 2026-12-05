
/* ============ 基础 ============ */
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const pad2=n=>String(n).padStart(2,'0');
const WEEK=['周日','周一','周二','周三','周四','周五','周六'];
const nowD=new Date();
const todayStr=`${nowD.getFullYear()}-${pad2(nowD.getMonth()+1)}-${pad2(nowD.getDate())}`;
const nowHM=`${pad2(nowD.getHours())}:${pad2(nowD.getMinutes())}`;
const offStr=off=>{const d=new Date();d.setDate(d.getDate()+off);return `${d.getFullYear()}-${pad2(d.getMonth()+1)}-${pad2(d.getDate())}`};
const dateLabel=ds=>{const d=new Date(ds+'T08:00:00');return `${d.getMonth()+1}月${d.getDate()}日 ${WEEK[d.getDay()]}`};
const minDiff=(a,b)=>{const[ah,am]=a.split(':').map(Number),[bh,bm]=b.split(':').map(Number);let d=(bh*60+bm)-(ah*60+am);if(d<0)d+=1440;return d};
const durHM=m=>m<60?`${m}分钟`:`${Math.floor(m/60)}h${m%60?m%60+'m':''}`;
const agoTxt=hm=>{const d=new Date();const nm=d.getHours()*60+d.getMinutes();let diff=nm-minDiff('00:00',hm);if(diff<0)diff+=1440;if(diff<1)return '刚刚';return durHM(diff)+'前'};
const esc=s=>String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/'/g,'&#39;');
const birth=new Date('2026-04-03T08:00:00');
function ageText(){const n=new Date();let m=(n.getFullYear()-birth.getFullYear())*12+n.getMonth()-birth.getMonth();let d=n.getDate()-birth.getDate();if(d<0){m--;d+=new Date(n.getFullYear(),n.getMonth(),0).getDate()}return `${m}个月${d}天`}
function monthFloat(){return Math.round((Date.now()-birth.getTime())/86400000/30.44*10)/10}
const mIdx=()=>Math.max(0,Math.min(12,Math.round(monthFloat())));

/* ============ 图标 ============ */
const I={
home:'<path d="M4 11l8-7 8 7"/><path d="M6 10v9h12v-9"/>',
clock:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
chart:'<path d="M5 20v-8M12 20V6M19 20v-5"/>',
star:'<path d="M12 4l2.35 4.9 5.15.7-3.8 3.7.95 5.2L12 15.9l-4.65 2.6.95-5.2-3.8-3.7 5.15-.7z"/>',
user:'<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0"/>',
feed:'<path d="M9.5 3.5h5l1.5 3h-8z"/><rect x="8" y="6.5" width="8" height="13.5" rx="2.5"/><path d="M11 10v3.5"/>',
diaper:'<path d="M3.5 6.5h17v3.5a7.5 7.5 0 0 1-7.5 7.5h-2a7.5 7.5 0 0 1-7.5-7.5z"/>',
moon:'<path d="M19.5 14A8 8 0 1 1 10 4.5 6.5 6.5 0 0 0 19.5 14z"/>',
food:'<ellipse cx="10" cy="6.8" rx="3" ry="3.6"/><path d="M10 10.5V20"/>',
diary:'<rect x="3.5" y="7" width="17" height="12" rx="2.5"/><circle cx="12" cy="13" r="3.4"/><path d="M8.5 7l1.2-2h4.6l1.2 2"/>',
ruler:'<rect x="5" y="3.5" width="14" height="17" rx="2"/><path d="M9 7.5h3M9 12h3M9 16.5h3"/>',
shield:'<path d="M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z"/>',
plus:'<path d="M12 5v14M5 12h14"/>',
share:'<circle cx="6" cy="12" r="2.4"/><circle cx="17" cy="6" r="2.4"/><circle cx="17" cy="18" r="2.4"/><path d="M8.2 10.9l6.6-3.8M8.2 13.1l6.6 3.8"/>',
download:'<path d="M12 4v10M8 10.5l4 4 4-4"/><path d="M4.5 19.5h15"/>',
cloud:'<path d="M7 18a4.5 4.5 0 1 1 .8-8.9A5.5 5.5 0 0 1 18.3 10 4 4 0 0 1 17 18z"/>'
};
const ic=(n,s=22)=>`<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${I[n]}</svg>`;
$$('[data-ico]').forEach(el=>{el.innerHTML=ic(el.dataset.ico, el.closest('.sb-right')?14:20)});

/* ============ 数据 ============ */
const KEY='bb_tracker_demo_v1';
function demoState(){
  const t=todayStr,y=offStr(-1);
  return {
    records:[
      {id:101,date:y,time:'22:30',type:'sleep',action:'start',scene:'夜间'},
      {id:102,date:y,time:'23:40',type:'diaper',kind:'尿',texture:'',cream:false,note:''},
      {id:103,date:t,time:'00:35',type:'feed',mode:'瓶喂',ml:120},
      {id:104,date:t,time:'01:20',type:'sleep',action:'start',scene:'夜间'},
      {id:105,date:t,time:'07:30',type:'sleep',action:'end',from:'01:20',scene:'夜间'},
      {id:106,date:t,time:'07:35',type:'feed',mode:'亲喂',side:'左侧',minutes:15},
      {id:107,date:t,time:'08:10',type:'diaper',kind:'便',texture:'正常',cream:false,note:''},
      {id:108,date:t,time:'08:40',type:'food',food:'高铁米粉',grams:25,like:'爱吃'},
      {id:109,date:t,time:'09:05',type:'feed',mode:'瓶喂',ml:150}
    ],
    sleeping:null,
    vaccines:[
      {n:'乙肝疫苗第1剂',m:'0月龄',s:'done',d:'2026-04-05'},
      {n:'乙肝疫苗第2剂',m:'1月龄',s:'done',d:'2026-05-10'},
      {n:'脊灰疫苗第1剂',m:'2月龄',s:'done',d:'2026-06-10'},
      {n:'脊灰疫苗第2剂',m:'3月龄',s:'done',d:'2026-07-10'},
      {n:'百白破疫苗第1剂',m:'3月龄',s:'done',d:'2026-07-10'},
      {n:'脊灰疫苗第3剂',m:'4月龄',s:'done',d:'2026-08-10'},
      {n:'百白破疫苗第2剂',m:'4月龄',s:'done',d:'2026-08-10'},
      {n:'百白破疫苗第3剂',m:'5月龄',s:'done',d:'2026-09-10'},
      {n:'流脑A群多糖第1剂',m:'6月龄',s:'done',d:'2026-10-14'},
      {n:'麻腮风减毒活疫苗第1剂',m:'8月龄',s:'due'},
      {n:'乙脑减毒活疫苗第1剂',m:'8月龄',s:'due'},
      {n:'流脑A群多糖第2剂',m:'9月龄',s:'future'},
      {n:'麻腮风减毒活疫苗第2剂',m:'18月龄',s:'future'},
      {n:'甲肝减毒活疫苗第1剂',m:'18月龄',s:'future'}
    ],
    growth:{h:70.5,w:8.6,hc:44,points:[{m:0,w:3.1},{m:1.1,w:4.1},{m:2.1,w:5.0},{m:3.1,w:5.9},{m:4.1,w:6.5},{m:5.1,w:7.0},{m:6.1,w:7.4},{m:7.1,w:7.8},{m:8.1,w:8.6}]},
    toggles:{feed:true,vaccine:true,sleep:false,sync:true},
    tlDay:0, tlFilter:'全部', statView:'week'
  };
}
let state;
try{state=JSON.parse(localStorage.getItem(KEY))||demoState()}catch(e){state=demoState()}
function save(){try{localStorage.setItem(KEY,JSON.stringify(state))}catch(e){}}

const META={
  feed:{n:'喂养',c:'#4CAF7D',cl:'#E7F4EC',ic:'feed'},
  sleep:{n:'睡眠',c:'#6B8FC2',cl:'#EAF1F8',ic:'moon'},
  diaper:{n:'尿布',c:'#E3A94F',cl:'#FBF3E3',ic:'diaper'},
  food:{n:'辅食',c:'#E8945A',cl:'#FCEFE8',ic:'food'},
  diary:{n:'日记',c:'#9B8CD9',cl:'#F1EEF9',ic:'diary'},
  growth:{n:'成长',c:'#3E9E6F',cl:'#E7F4EC',ic:'ruler'},
  vaccine:{n:'疫苗',c:'#61AB83',cl:'#E7F4EC',ic:'shield'}
};
function recTitle(r){
  switch(r.type){
    case 'feed':return r.mode==='亲喂'?`亲喂 · ${r.side} ${r.minutes}分钟`:`${r.mode} ${r.ml}ml`;
    case 'diaper':return `换尿布 · ${r.kind}${r.texture?'（'+r.texture+'）':''}`;
    case 'food':return `辅食 · ${r.food} ${r.grams}g · ${r.like}`;
    case 'sleep':return r.action==='start'?`入睡 · ${r.scene}`:`醒来 · 睡了 ${durHM(minDiff(r.from,r.time))}`;
    case 'diary':return `日记 · ${esc(r.text).slice(0,14)}${esc(r.text).length>14?'…':''}`;
    case 'growth':return `身高体重 · ${r.h}cm / ${r.w}kg${r.hc?' / 头围'+r.hc+'cm':''}`;
    case 'vaccine':return `疫苗接种 · ${r.name}`;
  }
}
const recsOf=d=>state.records.filter(r=>r.date===d);
const allSorted=()=>[...state.records].sort((a,b)=>(b.date+b.time).localeCompare(a.date+a.time));
const EDITABLE=['feed','diaper','sleep','food','diary'];

/* ============ 通用 UI ============ */
let toastTimer;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(toastTimer);toastTimer=setTimeout(()=>t.classList.remove('show'),1900)}
function setTab(p){$$('.page').forEach(el=>el.classList.toggle('active',el.id==='page-'+p));$$('.tab-btn').forEach(b=>b.classList.toggle('active',b.dataset.page===p))}
function chipRow(key,opts,cur){return `<div class="chips">${opts.map(o=>`<button class="chip ${String(cur)===String(o.v)?'on':''}" data-action="pick" data-key="${key}" data-val="${o.v}">${o.t}</button>`).join('')}</div>`}
function stepRow(label,key,val,delta,min,max,unit,fix){
  const v=fix?Number(val).toFixed(fix):val;
  return `<div class="step-row"><span class="step-label">${label}</span><span style="display:flex;align-items:center;gap:9px"><div class="stepper"><button data-action="step" data-key="${key}" data-delta="${-delta}" data-min="${min}" data-max="${max}">−</button><span class="stv">${v}</span><button data-action="step" data-key="${key}" data-delta="${delta}" data-min="${min}" data-max="${max}">+</button></div><span class="step-unit">${unit}</span></span></div>`;
}
function timeRow(label,key,val){return `<div class="step-row"><span class="step-label">${label}</span><input type="time" class="inp" style="width:120px" data-input="${key}" value="${val}"></div>`}
function dateRow(st){return `<div class="step-row"><span class="step-label">日期<span class="hint">可选过去补记</span></span><input type="date" class="inp" style="width:152px" data-input="date" min="2026-04-03" max="${todayStr}" value="${st.date||todayStr}"></div>`}
const clampDate=d=>{if(!d||d>todayStr)return todayStr;if(d<'2026-04-03')return '2026-04-03';return d};
function monthFloatAt(ds){return Math.round((new Date(ds+'T08:00:00').getTime()-birth.getTime())/86400000/30.44*10)/10}
function saveBtn(t){return `<button class="btn-primary" data-action="save">${t}</button>`}

/* ============ 首页 ============ */
function todayStats(){
  const rs=recsOf(todayStr);
  const feeds=rs.filter(r=>r.type==='feed');
  const ml=feeds.filter(r=>r.ml).reduce((s,r)=>s+r.ml,0);
  const qin=feeds.filter(r=>r.mode==='亲喂').reduce((s,r)=>s+r.minutes,0);
  const sleepMin=rs.filter(r=>r.type==='sleep'&&r.action==='end').reduce((s,r)=>s+minDiff(r.from,r.time),0);
  const diapers=rs.filter(r=>r.type==='diaper');
  const bians=diapers.filter(r=>r.kind!=='尿').length;
  const foods=rs.filter(r=>r.type==='food').length;
  const diary=rs.filter(r=>r.type==='diary').length;
  return {feeds,ml,qin,sleepMin,diapers,bians,foods,diary};
}
function lastOf(type){const rs=allSorted().filter(r=>r.type===type);return rs[0]}
function renderHome(){
  $('#baby-age').textContent=ageText()+' · 2026-04-03 出生';
  const s=todayStats();
  $('#home-grid').innerHTML=`
    <div class="tgc"><div class="tgv">${s.feeds.length} 次</div><div class="tgs">${s.ml?s.ml+'ml':''}${s.ml&&s.qin?' + ':''}${s.qin?s.qin+'分钟亲喂':''}</div><div class="tgl">喂养</div></div>
    <div class="tgc"><div class="tgv">${durHM(s.sleepMin)}</div><div class="tgs">含夜眠</div><div class="tgl">睡眠</div></div>
    <div class="tgc"><div class="tgv">${s.diapers.length} 次</div><div class="tgs">尿${s.diapers.length-s.bians} · 便${s.bians}</div><div class="tgl">尿布</div></div>
    <div class="tgc"><div class="tgv">${s.diary} 篇</div><div class="tgs">辅食${s.foods}次</div><div class="tgl">日记</div></div>`;
  const sb=$('#home-since');
  if(state.sleeping){sb.className='since-bar sleeping';sb.textContent=`宝宝正在睡觉 · 从 ${state.sleeping.start} 开始，已睡 ${durHM(minDiff(state.sleeping.start,nowHM))}`}
  else{
    sb.className='since-bar';
    const lf=lastOf('feed'),ld=lastOf('diaper');
    const dTag=r=>r.date===todayStr?'':'（'+dateLabel(r.date).split(' ')[0]+'）';
    sb.textContent=`距上次喂奶 ${lf?agoTxt(lf.time)+dTag(lf):'暂无记录'} · 距上次换尿布 ${ld?agoTxt(ld.time)+dTag(ld):'暂无记录'}`;
  }
  const QK=[['feed','喂奶'],['diaper','换尿布'],['sleep',state.sleeping?'醒来':'睡觉'],['food','辅食'],['diary','日记'],['growth','身高体重']];
  $('#quick-grid').innerHTML=QK.map(([k,l])=>{
    const m=META[k];
    return `<button class="qk ${k==='sleep'&&state.sleeping?'sleeping':''}" data-action="open-sheet" data-kind="${k}"><span class="qi" style="background:${m.cl};color:${m.c}">${ic(m.ic,22)}</span><span class="ql">${l}</span></button>`;
  }).join('');
  const recent=allSorted().slice(0,3);
  $('#home-recent').innerHTML=recent.map(r=>`
    <div class="recent-row"><span class="r-dot" style="background:${META[r.type].c}"></span>
    <span class="r-name">${recTitle(r)}</span>
    <span class="r-time">${r.date===todayStr?'':r.date===offStr(-1)?'昨天 ':dateLabel(r.date).split(' ')[0]+' '}${r.time}</span></div>`).join('')||'<div class="empty">还没有记录</div>';
  const due=state.vaccines.find(v=>v.s==='due');
  const ban=$('#home-banner');
  if(due){ban.style.display='flex';$('#hb-title').textContent=`${due.m}疫苗到期：${due.n}`;$('#hb-sub').textContent='记得在 7 天内预约接种 · 点击查看疫苗档案'}
  else ban.style.display='none';
}

/* ============ 时间线 ============ */
const FILTERS=['全部','喂养','睡眠','尿布','辅食','成长','日记'];
function renderTimeline(){
  const dayStr=offStr(state.tlDay);
  $('#tl-date').textContent=(state.tlDay===0?'今天 · ':state.tlDay===-1?'昨天 · ':'')+dateLabel(dayStr);
  $('#tl-next').disabled=state.tlDay>=0;
  $('#tl-chips').innerHTML=FILTERS.map(f=>`<button class="chip ${state.tlFilter===f?'on':''}" data-action="filter" data-v="${f}">${f}</button>`).join('');
  let recs=recsOf(dayStr);
  if(state.tlFilter!=='全部'){
    const mp={'喂养':['feed'],'睡眠':['sleep'],'尿布':['diaper'],'辅食':['food'],'成长':['growth','vaccine'],'日记':['diary']}[state.tlFilter];
    recs=recs.filter(r=>mp.includes(r.type));
  }
  recs.sort((a,b)=>b.time.localeCompare(a.time));
  $('#tl-list').innerHTML=recs.map(r=>{
    const m=META[r.type];
    return `<div class="tl-item">
      <span class="tl-time">${r.time}</span>
      <span class="tl-rail"><span class="tl-dot ${r.type==='sleep'&&r.action==='start'?'':'full'}" style="--c:${m.c}"></span><span class="tl-line"></span></span>
      <div class="tl-card"><div style="min-width:0"><div class="tl-name">${recTitle(r)}</div><div class="tl-sub">${m.n}${r.note?' · '+esc(r.note):''}</div></div><span style="display:flex;align-items:center;gap:4px;flex-shrink:0">${EDITABLE.includes(r.type)?`<button class="tl-undo tl-edit" data-action="edit" data-id="${r.id}">编辑</button>`:''}<button class="tl-undo" data-action="undo" data-id="${r.id}">撤销</button></span></div>
    </div>`;
  }).join('')||'<div class="empty">这一天还没有记录 · 可点右上角「＋ 补记」</div>';
}

/* ============ 统计 ============ */
const WEEK_ML=[760,820,790,850,810,870];
const WEEK_SLEEP=[770,740,760,700,720,690];
function barSVG(vals,labels,fmt,hi){
  const W=326,H=172,L=8,R=8,T=20,B=24,iw=W-L-R,ih=H-T-B;
  const mx=Math.max(...vals,1)*1.18, bw=Math.min(28,iw/vals.length*.5);
  let s='';
  [.25,.5,.75,1].forEach(f=>{const y=T+ih-ih*f;s+=`<line x1="${L}" y1="${y}" x2="${W-R}" y2="${y}" stroke="#EDF4EF"/>`});
  vals.forEach((v,i)=>{
    const x=L+iw/vals.length*(i+.5)-bw/2,h=Math.max(ih*v/mx,2),y=T+ih-h,last=i===vals.length-1;
    s+=`<rect x="${x}" y="${y}" width="${bw}" height="${h}" rx="6" fill="${last&&!hi?'#4CAF7D':hi===i?'#4CAF7D':'#C4E0CF'}"/>`;
    s+=`<text x="${x+bw/2}" y="${H-7}" text-anchor="middle" font-size="9.5" fill="${last?'#3E9E6F':'#7D8F85'}" font-weight="${last?'600':'400'}">${labels[i]}</text>`;
    s+=`<text x="${x+bw/2}" y="${y-5}" text-anchor="middle" font-size="9" fill="${last?'#3E9E6F':'#8AA094'}">${fmt(v)}</text>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${s}</svg>`;
}
function sleepBlocks(){
  const rs=recsOf(todayStr).filter(r=>r.type==='sleep').sort((a,b)=>a.time.localeCompare(b.time));
  const blocks=[];let open=null;
  rs.forEach(r=>{if(r.action==='start')open=r.time;else if(open){blocks.push([open,r.time]);open=null}});
  if(open)blocks.push([open,nowHM]);
  return blocks;
}
function sleepBarSVG(blocks){
  const W=326,H=58;
  const x=t=>{const[h,m]=t.split(':').map(Number);return 6+(h*60+m)/1440*(W-12)};
  let s=`<line x1="6" y1="42" x2="${W-6}" y2="42" stroke="#DFECE4"/>`;
  [0,6,12,18,24].forEach(h=>{const px=6+h/24*(W-12);s+=`<line x1="${px}" y1="40" x2="${px}" y2="44" stroke="#B0C4B6"/><text x="${px}" y="${H-2}" text-anchor="middle" font-size="9" fill="#8AA094">${h}时</text>`});
  blocks.forEach(([a,b])=>{s+=`<rect x="${x(a)}" y="16" width="${Math.max(x(b)-x(a),6)}" height="18" rx="6" fill="#6B8FC2" opacity=".85"/>`});
  if(state.sleeping){s+=`<circle cx="${x(nowHM)}" cy="25" r="4" fill="#3E6E9E"/>`}
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${s}</svg>`;
}
function renderStats(){
  $('#stat-seg').innerHTML=['day','week','month'].map(v=>`<button class="${state.statView===v?'on':''}" data-action="stat-view" data-v="${v}">${v==='day'?'日':v==='week'?'周':'月'}</button>`).join('');
  const s=todayStats(),el=$('#stats-body');
  if(state.statView==='day'){
    const blocks=sleepBlocks();
    el.innerHTML=`
    <div class="card"><div class="card-title" style="margin-bottom:8px">今日睡眠分布</div>${sleepBarSVG(blocks)}
      <div class="avg-line">${blocks.map(([a,b])=>`${a}–${b}`).join(' · ')||'今天还没睡'} · 共 ${durHM(s.sleepMin)}</div></div>
    <div class="card"><div class="card-title" style="margin-bottom:10px">今日摘要</div>
      <div class="sum-grid">
        <div class="sum-cell"><div class="sum-v">${s.ml} <small style="font-size:11px;color:var(--text-2)">ml</small></div><div class="sum-l">瓶喂 / 配方奶${s.qin?'（另亲喂'+s.qin+'分钟）':'（暂无亲喂）'}</div></div>
        <div class="sum-cell"><div class="sum-v">${durHM(s.sleepMin)}</div><div class="sum-l">总睡眠</div></div>
        <div class="sum-cell"><div class="sum-v">${s.diapers.length} 次</div><div class="sum-l">尿布 · 尿${s.diapers.length-s.bians} 便${s.bians}</div></div>
        <div class="sum-cell"><div class="sum-v">${s.foods} 次</div><div class="sum-l">辅食</div></div>
      </div></div>`;
  }else if(state.statView==='week'){
    const mlVals=[...WEEK_ML,s.ml||0],slVals=[...WEEK_SLEEP,s.sleepMin];
    const labels=[...Array(6)].map((_,i)=>{const d=new Date();d.setDate(d.getDate()-6+i);return WEEK[d.getDay()].slice(1)});labels.push('今天');
    const avgA=Math.round(mlVals.reduce((a,b)=>a+b,0)/7),avgB=Math.round(slVals.reduce((a,b)=>a+b,0)/7);
    el.innerHTML=`
    <div class="card"><div class="card-title" style="margin-bottom:8px">每日奶量（ml）</div>${barSVG(mlVals,labels,v=>Math.round(v))}
      <div class="avg-line">近 7 日日均 ${avgA}ml，今日进行中</div></div>
    <div class="card"><div class="card-title" style="margin-bottom:8px">每日睡眠时长</div>${barSVG(slVals,labels,v=>(v/60).toFixed(1)+'h')}
      <div class="avg-line">近 7 日日均 ${durHM(avgB)}，8 月龄建议 12–15h</div></div>
    <div class="card"><div class="card-title" style="margin-bottom:10px">尿布 · 尿 / 便比例（本周）</div>
      <div style="display:flex;height:14px;border-radius:7px;overflow:hidden"><i style="flex:0 0 85%;background:#6B8FC2"></i><i style="flex:1;background:#E3A94F"></i></div>
      <div class="legend"><span><i style="background:#6B8FC2"></i>尿 34 次</span><span><i style="background:#E3A94F"></i>便 6 次</span></div>
      <div class="avg-line">日均 5.7 次，性状正常 · 比上两周多 1 次便</div></div>`;
  }else{
    const rows=[['11月上旬',780,13.1],['11月中旬',820,12.7],['11月下旬',800,12.9],['本周（进行中）',815,12.6]];
    el.innerHTML=`<div class="card"><div class="card-title" style="margin-bottom:10px">近 4 周对比</div>${
      rows.map(([t,ml,sl])=>`<div style="margin-bottom:12px"><div style="display:flex;justify-content:space-between;font-size:12.5px"><span style="font-weight:500">${t}</span><span style="color:var(--text-2)">日均 ${ml}ml · ${sl}h</span></div><div class="wbar"><i style="width:${(ml-700)/200*100}%"></i></div></div>`).join('')
    }<div class="avg-line">奶量平稳，睡眠随白天小睡并拢略降 · 均在正常区间</div></div>`;
  }
}

/* ============ 成长 ============ */
const REF={p50:[3.2,4.2,5.1,5.8,6.4,6.9,7.3,7.6,7.9,8.2,8.5,8.7,9.0],p3:[2.4,3.6,4.2,4.4,5.0,5.4,5.7,6.1,6.3,6.4,6.6,6.8,7.0],p97:[4.2,5.3,6.1,7.0,7.6,8.3,8.9,9.2,9.5,9.8,10.1,10.5,10.8]};
function pctOf(v){const i=mIdx(),p50=REF.p50[i],p97=REF.p97[i];return Math.max(1,Math.min(99,Math.round(50+(v-p50)/(p97-p50)*45)))}
function curveSVG(){
  const W=326,H=214,L=30,R=10,T=14,B=26,iw=W-L-R,ih=H-T-B;
  const X=m=>L+m/12*iw, Y=w=>T+(11.5-w)/9.5*ih;
  const path=arr=>arr.map((v,i)=>`${i?'L':'M'}${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  let s='';
  [3,6,9].forEach(w=>{s+=`<line x1="${L}" y1="${Y(w)}" x2="${W-R}" y2="${Y(w)}" stroke="#EDF4EF"/><text x="${L-5}" y="${Y(w)+3}" text-anchor="end" font-size="9" fill="#8AA094">${w}kg</text>`});
  [0,3,6,9,12].forEach(m=>{s+=`<text x="${X(m)}" y="${H-8}" text-anchor="middle" font-size="9" fill="#8AA094">${m}${m?'':'月'}</text>`});
  s+=`<path d="${path(REF.p3)}" fill="none" stroke="#DCE9E0" stroke-width="1.5"/>`;
  s+=`<path d="${path(REF.p97)}" fill="none" stroke="#DCE9E0" stroke-width="1.5"/>`;
  s+=`<path d="${path(REF.p50)}" fill="none" stroke="#A9C6B4" stroke-width="1.5" stroke-dasharray="4 3"/>`;
  const pts=state.growth.points;
  s+=`<path d="${pts.map((p,i)=>`${i?'L':'M'}${X(p.m).toFixed(1)},${Y(p.w).toFixed(1)}`).join(' ')}" fill="none" stroke="#4CAF7D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
  pts.forEach(p=>{s+=`<circle cx="${X(p.m).toFixed(1)}" cy="${Y(p.w).toFixed(1)}" r="2.6" fill="#fff" stroke="#4CAF7D" stroke-width="1.8"/>`});
  const last=pts[pts.length-1];
  s+=`<circle cx="${X(last.m).toFixed(1)}" cy="${Y(last.w).toFixed(1)}" r="4.2" fill="#4CAF7D"/>`;
  s+=`<text x="${X(last.m)-4}" y="${Y(last.w)-9}" text-anchor="end" font-size="10" font-weight="600" fill="#3E9E6F">${state.growth.w}kg</text>`;
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${s}</svg>`;
}
const MILESTONES=[
  {t:'第一次社交性微笑',m:'2 个月',s:'done',d:'2026-06-08'},
  {t:'稳稳抬头 90°',m:'3 个月',s:'done',d:'2026-07-12'},
  {t:'翻身',m:'5 个月',s:'done',d:'2026-09-15'},
  {t:'独坐',m:'7 个月',s:'done',d:'2026-11-20'},
  {t:'扶物站立',m:'约 10 个月',s:'doing',d:'预计 2027-02'},
  {t:'独走几步',m:'约 13 个月',s:'todo',d:'预计 2027-05'}
];
function renderGrowth(){
  $('#g-age').textContent='小满 · '+ageText();
  const g=state.growth;
  $('#g-metrics').innerHTML=`
    <div class="mgc"><div class="mgv">${g.h}<small> cm</small></div><div class="mgl">身长（躺测）</div><div class="mgp">约 P58</div></div>
    <div class="mgc"><div class="mgv">${g.w}<small> kg</small></div><div class="mgl">体重</div><div class="mgp">约 P${pctOf(g.w)}</div></div>
    <div class="mgc"><div class="mgv">${g.hc}<small> cm</small></div><div class="mgl">头围</div><div class="mgp">约 P56</div></div>`;
  $('#g-curve').innerHTML=curveSVG();
  const MC={done:'#4CAF7D',doing:'#6B8FC2',todo:'#B8C6BD'};
  const ST={done:['已完成','#E7F4EC','#3E9E6F'],doing:['进行中','#EAF1F8','#4A6C99'],todo:['未开始','#F0F4F1','#8AA094']};
  $('#g-ms').innerHTML=MILESTONES.map(x=>`
    <div class="ms-item">
      <span class="ms-rail"><span class="ms-dot ${x.s==='done'?'full':''}" style="--c:${MC[x.s]}"></span><span class="ms-line"></span></span>
      <div class="ms-body"><div class="ms-title">${x.t}<span class="ms-tag" style="background:${ST[x.s][1]};color:${ST[x.s][2]}">${ST[x.s][0]}</span></div><div class="ms-meta">${x.m} · ${x.d}</div></div>
    </div>`).join('');
  const done=state.vaccines.filter(v=>v.s==='done').length;
  const due=state.vaccines.filter(v=>v.s==='due');
  const future=state.vaccines.filter(v=>v.s==='future').slice(0,3);
  const recentDone=state.vaccines.filter(v=>v.s==='done').slice(-2).reverse();
  $('#v-done').textContent=`已完成 ${done} 剂`;
  let h='';
  if(due.length)h+=`<div class="v-next"><span style="color:#D89A2B">${ic('shield',20)}</span><span style="min-width:0"><div class="v-name">${due[0].n}</div><div class="v-meta">${due[0].m} · 已到接种月龄，7 天内预约${due.length>1?'（还有 '+due[1].n+'）':''}</div></span><button class="v-btn" data-action="open-vaccine" data-vi="${state.vaccines.indexOf(due[0])}">打卡接种</button></div>`;
  h+=`<div class="v-sect">接下来</div>`+future.map(v=>`<div class="v-row"><span class="v-dot" style="background:#C7D9CC"></span>${v.n}<span class="when">${v.m}</span></div>`).join('');
  h+=`<div class="v-sect">最近完成</div>`+recentDone.map(v=>`<div class="v-row"><span class="v-dot" style="background:#4CAF7D"></span>${v.n}<span class="when">${v.d.slice(5).replace('-','/')}</span></div>`).join('');
  $('#v-body').innerHTML=h;
}

/* ============ 底部面板 ============ */
let sheet={kind:null,st:{},editId:null};
function defaultSt(kind){
  const t=nowHM,d=todayStr;
  switch(kind){
    case 'feed':return {mode:'瓶喂',side:'左侧',minutes:15,ml:150,time:t,date:d};
    case 'diaper':return {kind:'尿',texture:'正常',cream:false,note:'',time:t,date:d};
    case 'sleep':return {scene:'小睡',time:t,date:d};
    case 'food':return {food:'',grams:20,like:'爱吃',time:t,date:d};
    case 'diary':return {text:'',time:t,date:d};
    case 'growth':return {h:state.growth.h,w:state.growth.w,hc:state.growth.hc,time:t,date:d};
    case 'vaccine':return {vi:0,date:d};
  }
}
function openSheet(kind,vi){
  sheet.kind=kind;sheet.editId=null;sheet.st=defaultSt(kind);
  if(kind==='vaccine'&&vi!=null)sheet.st.vi=vi;
  renderSheet();$('#mask').classList.add('show');$('#sheet').classList.add('show');
}
function openEdit(id){
  const r=state.records.find(x=>String(x.id)===String(id));
  if(!r||!EDITABLE.includes(r.type))return;
  sheet.kind=r.type;sheet.editId=r.id;sheet.st=defaultSt(r.type);
  sheet.st.date=r.date;sheet.st.time=r.time;
  if(r.type==='feed'){sheet.st.mode=r.mode;if(r.mode==='亲喂'){sheet.st.side=r.side;sheet.st.minutes=r.minutes}else sheet.st.ml=r.ml}
  if(r.type==='diaper'){sheet.st.kind=r.kind;sheet.st.texture=r.texture||'正常';sheet.st.cream=!!r.cream;sheet.st.note=r.note||''}
  if(r.type==='food'){sheet.st.food=r.food;sheet.st.grams=r.grams;sheet.st.like=r.like}
  if(r.type==='diary'){sheet.st.text=r.text}
  if(r.type==='sleep'){if(r.action==='start')sheet.st.scene=r.scene||'小睡';else sheet.st.from=r.from}
  renderSheet();$('#mask').classList.add('show');$('#sheet').classList.add('show');
}
function closeSheet(){$('#mask').classList.remove('show');$('#sheet').classList.remove('show');sheet.kind=null}
function renderSheet(){
  const st=sheet.st,k=sheet.kind,b=$('#sheet-body');if(!k)return;
  const ed=!!sheet.editId;
  if(k==='catchup'){
    $('#sheet-title').textContent='补记';
    b.innerHTML=`<div class="field-label" style="margin:0">选择类型后填写详情与发生时间，日期可选过去 14 天内的任意一天</div>
      <div class="chips">${[['feed','喂奶'],['sleep','睡眠'],['diaper','换尿布'],['food','辅食'],['diary','日记']].map(([v,t])=>`<button class="chip" data-action="open-sheet" data-kind="${v}">${t}</button>`).join('')}</div>`;
    return;
  }
  if(k==='feed'){
    $('#sheet-title').textContent=(ed?'编辑 · ':'')+'喂奶';
    let extra=st.mode==='亲喂'
      ?`<div><div class="field-label">侧别</div>${chipRow('side',[{v:'左侧',t:'左侧'},{v:'右侧',t:'右侧'},{v:'双侧',t:'双侧'}],st.side)}</div>
        ${stepRow('时长','minutes',st.minutes,5,5,60,'分钟')}`
      :`${stepRow('奶量','ml',st.ml,10,10,400,'ml')}${st.mode==='配方奶'?'<div class="field-label" style="margin:0">冲调比例按奶粉罐说明，水温 40–45℃</div>':''}`;
    b.innerHTML=`<div><div class="field-label">方式</div>${chipRow('mode',[{v:'亲喂',t:'亲喂'},{v:'瓶喂',t:'瓶喂（母乳/配方奶）'},{v:'配方奶',t:'配方奶'}],st.mode)}</div>${extra}${dateRow(st)}${timeRow('时间','time',st.time)}${saveBtn(ed?'保存修改':'记录喂奶')}`;
  }else if(k==='diaper'){
    $('#sheet-title').textContent=(ed?'编辑 · ':'')+'换尿布';
    b.innerHTML=`<div><div class="field-label">类型</div>${chipRow('kind',[{v:'尿',t:'尿'},{v:'便',t:'便'},{v:'尿+便',t:'尿+便'}],st.kind)}</div>
      ${st.kind!=='尿'?`<div><div class="field-label">性状</div>${chipRow('texture',[{v:'正常',t:'正常'},{v:'偏软',t:'偏软'},{v:'水样',t:'水样'},{v:'颗粒',t:'颗粒'}],st.texture)}</div>`:''}
      <div>${chipRow('cream',[{v:true,t:'涂了护臀霜'},{v:false,t:'未涂护臀霜'}],st.cream)}</div>
      <input class="inp" placeholder="备注（如：有一点红屁屁）" data-input="note" value="${esc(st.note||'')}">
      ${dateRow(st)}${timeRow('时间','time',st.time)}${saveBtn(ed?'保存修改':'记录换尿布')}`;
  }else if(k==='sleep'){
    if(ed){
      const r=state.records.find(x=>String(x.id)===String(sheet.editId));
      if(r&&r.action==='start'){
        $('#sheet-title').textContent='编辑 · 入睡';
        b.innerHTML=`<div><div class="field-label">场景</div>${chipRow('scene',[{v:'小睡',t:'白天小睡'},{v:'夜间',t:'夜间睡眠'}],st.scene)}</div>${dateRow(st)}${timeRow('入睡时间','time',st.time)}${saveBtn('保存修改')}`;
      }else{
        $('#sheet-title').textContent='编辑 · 醒来';
        b.innerHTML=`<div class="sleep-info">入睡时间 ${st.from}，原时长 ${durHM(minDiff(st.from,st.time))}，修改后自动重算。</div>${dateRow(st)}${timeRow('醒来时间','time',st.time)}${saveBtn('保存修改')}`;
      }
    }else if(state.sleeping){
      $('#sheet-title').textContent='记录醒来';
      b.innerHTML=`<div class="sleep-info">宝宝于 ${state.sleeping.start} 入睡（${state.sleeping.scene}），已睡 <b>${durHM(minDiff(state.sleeping.start,nowHM))}</b>。辛苦啦，抱抱。</div>${timeRow('醒来时间','time',st.time)}${saveBtn('记录醒来')}`;
    }else{
      $('#sheet-title').textContent='开始睡觉';
      b.innerHTML=`<div><div class="field-label">场景</div>${chipRow('scene',[{v:'小睡',t:'白天小睡'},{v:'夜间',t:'夜间睡眠'}],st.scene)}</div>${dateRow(st)}${timeRow('入睡时间','time',st.time)}${saveBtn('开始记录睡眠')}`;
    }
  }else if(k==='food'){
    $('#sheet-title').textContent=(ed?'编辑 · ':'')+'辅食';
    b.innerHTML=`<input class="inp" placeholder="今天吃了什么？如：南瓜泥" data-input="food" value="${esc(st.food||'')}">
      <div><div class="field-label">常吃</div><div class="chips">${['高铁米粉','南瓜泥','苹果泥','蛋黄'].map(x=>`<button class="chip" data-action="pick" data-key="food" data-val="${x}">${x}</button>`).join('')}</div></div>
      ${stepRow('分量','grams',st.grams,10,10,300,'g')}
      <div><div class="field-label">接受度</div>${chipRow('like',[{v:'爱吃',t:'爱吃'},{v:'一般',t:'一般'},{v:'拒绝',t:'拒绝'}],st.like)}</div>
      ${dateRow(st)}${timeRow('时间','time',st.time)}${saveBtn(ed?'保存修改':'记录辅食')}`;
  }else if(k==='diary'){
    $('#sheet-title').textContent=(ed?'编辑 · ':'')+'宝宝日记';
    b.innerHTML=`<textarea class="inp" placeholder="今天的心情、趣事、第一次…" data-input="text">${esc(st.text||'')}</textarea>
      <button class="chip" data-action="photo" style="align-self:flex-start">添加照片（演示占位）</button>
      ${dateRow(st)}${saveBtn(ed?'保存修改':'保存日记')}`;
  }else if(k==='growth'){
    $('#sheet-title').textContent='身高体重';
    b.innerHTML=`${stepRow('身长','h',st.h,0.5,30,130,'cm',1)}${stepRow('体重','w',st.w,0.1,2,25,'kg',1)}${stepRow('头围','hc',st.hc,0.5,25,60,'cm',1)}${dateRow(st)}${saveBtn('更新成长档案')}`;
  }else if(k==='vaccine'){
    const v=state.vaccines[st.vi];
    $('#sheet-title').textContent='接种打卡';
    b.innerHTML=`<div class="sleep-info" style="background:#EFF7F1;color:#3E6E5A"><b>${v.n}</b> · ${v.m}<br>接种后留观 30 分钟，24 小时内别洗澡。</div>
      <div class="step-row"><span class="step-label">接种日期</span><input type="date" class="inp" style="width:152px" data-input="date" min="2026-04-03" max="${todayStr}" value="${st.date}"></div>
      ${saveBtn('完成接种打卡')}`;
  }
}
function saveSheet(){
  const st=sheet.st,k=sheet.kind;if(!k||k==='catchup')return;
  const ed=!!sheet.editId,dt=clampDate(st.date),t=st.time||nowHM;
  if(k==='vaccine'){
    const v=state.vaccines[st.vi];v.s='done';v.d=dt;
    const rec={id:Date.now(),date:dt,time:t,type:'vaccine',name:v.n};
    state.records.push(rec);save();closeSheet();renderAll();
    toast('已记录接种 · '+v.n+'，下一剂提醒已更新');return;
  }
  if(ed){
    const i=state.records.findIndex(x=>String(x.id)===String(sheet.editId));
    if(i<0){closeSheet();return}
    const old=state.records[i];
    const upd=Object.assign({},old,{date:dt,time:t});
    if(k==='feed'){upd.mode=st.mode;if(st.mode==='亲喂'){upd.side=st.side;upd.minutes=st.minutes;delete upd.ml}else{upd.ml=st.ml;delete upd.side;delete upd.minutes}}
    else if(k==='diaper'){upd.kind=st.kind;upd.texture=st.kind!=='尿'?st.texture:'';upd.cream=!!st.cream;upd.note=st.note||''}
    else if(k==='food'){upd.food=st.food;upd.grams=st.grams;upd.like=st.like}
    else if(k==='diary'){upd.text=st.text}
    else if(k==='sleep'&&old.action==='start'){
      upd.scene=st.scene;
      const end=state.records.find(x=>x.type==='sleep'&&x.action==='end'&&x.from===old.time);
      if(end)end.from=t;
      if(state.sleeping&&state.sleeping.start===old.time)state.sleeping.start=t;
    }
    state.records[i]=upd;save();closeSheet();renderAll();
    toast(dt!==todayStr?'已修改 · 同步到 '+dateLabel(dt).split(' ')[0]:'已修改该条记录');return;
  }
  let rec=null,msg='';
  if(k==='feed'){rec={type:'feed',time:t,mode:st.mode};if(st.mode==='亲喂'){rec.side=st.side;rec.minutes=st.minutes}else rec.ml=st.ml;msg='已记录喂奶 · '+recTitle(rec)}
  else if(k==='diaper'){rec={type:'diaper',time:t,kind:st.kind,texture:st.kind!=='尿'?st.texture:'',cream:!!st.cream,note:st.note||''};msg='已记录换尿布'}
  else if(k==='sleep'){
    if(state.sleeping){rec={type:'sleep',time:t,action:'end',from:state.sleeping.start,scene:state.sleeping.scene};state.sleeping=null;msg='已记录醒来 · 睡了 '+durHM(minDiff(rec.from,t))}
    else{rec={type:'sleep',time:t,action:'start',scene:st.scene};state.sleeping={start:t,scene:st.scene};msg='晚安，已开始记录睡眠'}
  }
  else if(k==='food'){if(!st.food){toast('先填一下食物名称');return}rec={type:'food',time:t,food:st.food,grams:st.grams,like:st.like};msg='已记录辅食 · '+st.food}
  else if(k==='diary'){if(!st.text){toast('写点什么再保存吧');return}rec={type:'diary',time:t,text:st.text};msg='日记已保存'}
  else if(k==='growth'){
    const m=monthFloatAt(dt),pts=state.growth.points;
    if(m>pts[pts.length-1].m+0.3)pts.push({m,w:st.w});
    if((Date.now()-new Date(dt+'T08:00:00').getTime())/86400000<=3){state.growth.h=st.h;state.growth.w=st.w;state.growth.hc=st.hc}
    rec={type:'growth',time:t,h:st.h,w:st.w,hc:st.hc};msg='成长档案已更新 · 体重约 P'+pctOf(st.w);
    state.records.push(Object.assign({id:Date.now(),date:dt},rec));save();closeSheet();renderAll();
    toast(msg+(dt!==todayStr?'（记入 '+dateLabel(dt).split(' ')[0]+' 曲线）':''));return;
  }
  rec.id=Date.now();rec.date=dt;
  state.records.push(rec);save();closeSheet();renderAll();
  toast(dt!==todayStr?'已补记到 '+dateLabel(dt).split(' ')[0]+' · '+msg:msg);
}
function undo(id){
  const r=state.records.find(x=>String(x.id)===String(id));
  state.records=state.records.filter(x=>String(x.id)!==String(id));
  if(r&&r.type==='sleep'&&r.action==='start'&&state.sleeping&&state.sleeping.start===r.time&&r.date===todayStr)state.sleeping=null;
  save();renderAll();toast('已撤销该条记录');
}

/* ============ 事件 ============ */
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-action]');if(!el)return;
  const a=el.dataset.action,st=sheet.st||{};
  switch(a){
    case 'tab':setTab(el.dataset.page);break;
    case 'goto':setTab(el.dataset.page);break;
    case 'goto-vaccine':setTab('growth');setTimeout(()=>$('#g-vaccine').scrollIntoView({behavior:'smooth',block:'center'}),80);break;
    case 'open-sheet':openSheet(el.dataset.kind);break;
    case 'open-vaccine':openSheet('vaccine',+el.dataset.vi);break;
    case 'close-sheet':closeSheet();break;
    case 'pick':sheet.st[el.dataset.key]=el.dataset.val==='true'?true:el.dataset.val==='false'?false:el.dataset.val;renderSheet();break;
    case 'step':{const key=el.dataset.key;let v=(parseFloat(st[key])||0)+parseFloat(el.dataset.delta);v=Math.min(parseFloat(el.dataset.max),Math.max(parseFloat(el.dataset.min),v));st[key]=Math.round(v*10)/10;renderSheet();break}
    case 'save':saveSheet();break;
    case 'undo':undo(el.dataset.id);break;
    case 'edit':openEdit(el.dataset.id);break;
    case 'day-shift':state.tlDay=Math.max(-14,Math.min(0,state.tlDay+ +el.dataset.d));save();renderTimeline();break;
    case 'filter':state.tlFilter=el.dataset.v;save();renderTimeline();break;
    case 'stat-view':state.statView=el.dataset.v;save();renderStats();break;
    case 'toggle':{state.toggles[el.dataset.k]=!state.toggles[el.dataset.k];save();renderMe();toast(el.dataset.k==='vaccine'?(state.toggles.vaccine?'疫苗接种提醒已开启':'疫苗接种提醒已关闭'):'设置已保存');break}
    case 'demo-toast':toast(el.dataset.msg);break;
    case 'photo':toast('演示版暂不支持上传照片，先记文字吧');break;
    case 'reset-demo':if(confirm('重置全部演示数据？你手动记录的内容也会清空')){localStorage.removeItem(KEY);location.reload()}break;
  }
});
document.addEventListener('input',e=>{
  const k=e.target.dataset.input;
  if(k&&sheet.kind)sheet.st[k]=e.target.value;
});

/* ============ 我的 ============ */
function renderMe(){
  $('#me-age').textContent=ageText();
  $$('.sw').forEach(sw=>sw.classList.toggle('on',!!state.toggles[sw.dataset.k]));
}

/* ============ 启动 ============ */
function renderAll(){renderHome();renderTimeline();renderStats();renderGrowth();renderMe()}
function tick(){$('#sb-time').textContent=`${pad2(new Date().getHours())}:${pad2(new Date().getMinutes())}`}
tick();setInterval(tick,30000);
renderAll();
