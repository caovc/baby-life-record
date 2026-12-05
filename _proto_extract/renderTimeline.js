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