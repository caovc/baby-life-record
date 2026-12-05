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