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