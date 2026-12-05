function undo(id){
  const r=state.records.find(x=>String(x.id)===String(id));
  state.records=state.records.filter(x=>String(x.id)!==String(id));
  if(r&&r.type==='sleep'&&r.action==='start'&&state.sleeping&&state.sleeping.start===r.time&&r.date===todayStr)state.sleeping=null;
  save();renderAll();toast('已撤销该条记录');
}