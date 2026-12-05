function sleepBarSVG(blocks){
  const W=326,H=58;
  const x=t=>{const[h,m]=t.split(':').map(Number);return 6+(h*60+m)/1440*(W-12)};
  let s=`<line x1="6" y1="42" x2="${W-6}" y2="42" stroke="#DFECE4"/>`;
  [0,6,12,18,24].forEach(h=>{const px=6+h/24*(W-12);s+=`<line x1="${px}" y1="40" x2="${px}" y2="44" stroke="#B0C4B6"/><text x="${px}" y="${H-2}" text-anchor="middle" font-size="9" fill="#8AA094">${h}时</text>`});
  blocks.forEach(([a,b])=>{s+=`<rect x="${x(a)}" y="16" width="${Math.max(x(b)-x(a),6)}" height="18" rx="6" fill="#6B8FC2" opacity=".85"/>`});
  if(state.sleeping){s+=`<circle cx="${x(nowHM)}" cy="25" r="4" fill="#3E6E9E"/>`}
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;display:block">${s}</svg>`;
}