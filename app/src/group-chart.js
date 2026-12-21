import { svg, use } from './art.js';
import { points } from './round.js';
export const colors=['#98c5ff','#ffbb54','#b2dcb6','#fc9fb4','#f4b8a0'];
export const avatars=['tim','dam','ken','zee','you'];
export function avatar(i){return svg('-6 -3 255 255',`<rect x="-6" y="-3" width="255" height="255" fill="${colors[i-1]}"/>${use(avatars[i-1])}`,'face')}
const esc=(value)=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
// Short marker for a nickname that cannot fit the label lane; the table keeps the full name.
const seatMark=(seat)=>'ABCDE'[seat-1]||String(seat);
// Fit the visible prefix around 100 points with a symmetric, padded, clean-step scale.
function priceScale(quotes){
 const dev=quotes.reduce((m,q)=>Math.max(m,Math.abs(q-10000)),0)/100;
 const room=Math.max(3,dev+Math.max(.5,dev*.1));
 const steps=[1,2,5,10,20,50,100,200,500,1000];
 const step=steps.find(s=>room<=3*s)??Math.ceil(room/3);
 const half=Math.ceil(room/step)*step;
 return {step,half,lo:100-half,hi:100+half};
}
// Rather than moving exits to separate nearby sales, keep real coordinates and fan out the labels.
export function graph(v,w,h){
 const W=Math.max(200,Math.round(Number(w)||0)),H=Math.max(140,Math.round(Number(h)||0));
 const end=v.state==='result', tx=v.tick, mine=v.sold;
 const left=end?24:36,right=W-22,top=end?66:17,bottom=H-(end?66:30);
 const visible=Array.isArray(v.quotes)?v.quotes.slice(0,tx+1):[];
 const {step,half,lo,hi}=priceScale(visible.length?visible:[10000]);
 const yq=q=>top+(bottom-top)*(100+half-q/100)/(2*half);
 const x=t=>left+(right-left)*t/30,y=t=>yq(v.quotes[t]);
 const ink='#1a1721',pen='#dc2c22',blue='#2345b8';
 let body='<defs><pattern id="shade" patternUnits="userSpaceOnUse" width="7" height="7" patternTransform="rotate(35)"><path d="M0 0V7" stroke="#2345b8" stroke-width="2"/></pattern></defs>';
 for(let p=hi;p>=lo;p-=step){
  const gy=yq(p*100);
  body+=`<path d="M${left} ${gy}H${right}" stroke="#655f58" opacity="${p===100?'.63':'.22'}" ${p===100?'stroke-dasharray="4 5"':''}/>`;
  body+=`<text fill="#615c55" x="${end?left-2:left-7}" y="${gy+4}" text-anchor="end" font-size="${end?10:12}">${p}</text>`;
 }
 for(let i=0;i<=30;i+=5){body+=`<path d="M${x(i)} ${top}V${bottom}" stroke="#655f58" opacity=".15"/>`;
 if(!end&&(W>480||i%10===0))body+=`<text fill="#615c55" x="${x(i)}" y="${H-8}" font-size="12" text-anchor="middle">${i}s</text>`;}
 const path=visible.map((q,t)=>`${x(t)},${yq(q)}`).join(' ');
 body+=`<polygon points="${left},${bottom} ${path} ${x(tx)},${bottom}" fill="url(#shade)" opacity=".16"/><polyline points="${path}" fill="none" stroke="${blue}" stroke-width="${end?3.2:4.2}" stroke-linecap="round" stroke-linejoin="round"/>`;
 const dot=(t,c,r)=>`<circle cx="${x(t)}" cy="${y(t)}" r="${r}" stroke="#fffdf6" stroke-width="2" fill="${c}"/>`;
 if(!end)body+=`<path d="M${x(tx)} ${top}V${bottom}" stroke="${blue}" opacity=".6" stroke-dasharray="3 4"/>`+dot(tx,blue,7);
 if(end){
  const order=[...v.rows].sort((a,b)=>a.t-b.t||a.seat-b.seat);
  const lanes=[order.filter((_,i)=>i%2===0),order.filter((_,i)=>i%2===1)];
  let tags='';
  // Alternate lanes, preserving temporal order even when all five sell on one tick.
  // Each lane gets its own horizontal slots, clamped so every avatar and label stays in bounds.
  const padX=46;
  for(let li=0;li<lanes.length;li++){
   const lane=lanes[li],above=li===0,n=lane.length;
   if(!n)continue;
   const usable=Math.max(60,W-2*padX),seg=usable/n;
   const tagWidth=Math.min(84,Math.max(28,seg-6));
   for(let ix=0;ix<n;ix++){
    const {name,t,seat,q}=lane[ix],me=name===v.name;
    const slotL=padX+ix*seg,slotR=slotL+seg;
    const lo=slotL+tagWidth/2,hi=slotR-tagWidth/2;
    const a=lo<=hi?Math.max(lo,Math.min(hi,x(t))):(slotL+slotR)/2;
    const b=above?23:H-39;
    const c=me?pen:ink;
    const full=me?'You':name;
    const text=full.length*8<=tagWidth-2?full:seatMark(seat);
    body+=`<path d="M${x(t)} ${y(t)+(above?-1:1)*(t===mine?13:5)} L${a} ${b+(above?28:-16)}" stroke="${c}" stroke-width="${me?2:1.4}" ${me?'':'stroke-dasharray="4 3"'}/>`;
    if(t!==mine)body+=dot(t,ink,5);
    tags+=`<g transform="translate(${a} ${b})" data-pin="${esc(name)}"><title>${esc(name)}, ${t}s, ${points(q)}</title><defs><clipPath id="guest${seat}"><circle r="14"/></clipPath></defs><circle r="16" fill="${c}"/><g clip-path="url(#guest${seat})"><circle r="14" fill="${colors[seat-1]}"/>${use(avatars[seat-1],'translate(-14 -14) scale(.115)')}</g><text y="28" font-size="12" fill="${me?'#ad1824':ink}" text-anchor="middle" font-weight="700" paint-order="stroke" stroke="#fffdf6" stroke-width="3">${esc(text)}</text></g>`;
   }
  }
  body+=tags;
 }
 if(mine!==null)body+=dot(mine,pen,5.5)+`<path transform="translate(${x(mine)} ${y(mine)}) rotate(-9)" d="M10 -12C-3 -17 -23 -8 -19 4S8 19 18 6 6 -19 -12 -8" stroke="${pen}" stroke-width="3.4" stroke-linecap="round" fill="none"/>`;
 return svg(`0 0 ${W} ${H}`,body,'graph',end?'All exits. Names, times and points in the rankings.':`${points(v.quotes[tx])} points at ${tx} seconds`);
}
