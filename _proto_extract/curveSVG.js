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