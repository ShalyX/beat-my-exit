import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
export const digest = str => createHash('sha256').update(str).digest('hex');
// Never bundle the group bank into the HTML, or serve the project root.
export function parsePool(text){
 const [header,...rows]=text.trim().split(/\r?\n/);
 const tapes=[]; let first, prev=0;
 if(header!=='unix_minute,close_usd,hundredths'||!rows.length||rows.length%31)throw Error('Incomplete quote bank');
 for (const [i,row] of rows.entries()){
  const fields=row.split(',');const [t,v,q]=fields.map(Number);
  if(i%31===0){first=v;tapes.push({start:t,quotes:[]})}
  if(fields.length!==3||!(v>0)||!Number.isSafeInteger(t)||t%60||t<=prev||(i%31&&t!==prev+60)||
   (t>=1797514140&&t<=1797515940)||!Number.isSafeInteger(q)||q<8000||q>14000||q!==Math.round(v*10000/first))throw Error(`Bad historical minute at row ${i+2}`);
  tapes.at(-1).quotes.push(q);prev=t;
 }
 return tapes.map(t=>Object.freeze({...t,quotes:Object.freeze(t.quotes),hash:digest(JSON.stringify(t))}));
}
// v1 window hashes stay valid for old challenges. Bind origin as well for new markets.
const legacy = parsePool(readFileSync(new URL('./replays.csv',import.meta.url),'utf8'))
 .map(x=>Object.freeze({...x,pair:'NOAH/SOL',address:'CbKy3PzQogvsYe5TyBPd2edUYVJrtXf1KXmQE2WGzK9n'}));
export function marketsFrom(entries){
 const tapes=[], seen=new Set();
 for(const {pair,address,windows} of entries){
  if(!/^[A-Za-z0-9]{1,10}\/(SOL|USDC)$/.test(pair)||!/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(address))throw Error('Bad market');
  for(const {start,close} of windows){
   if(!Number.isSafeInteger(start)||start%60||!Array.isArray(close)||close.length!==31)throw Error('Broken replay');
   const quotes=close.map((v,i)=>{
    const minute=address+':'+(start+60*i),q=Math.round(10000*v/close[0]);
    if(!Number.isFinite(v)||v<=0||q<8000||q>13000||seen.has(minute))throw Error('Bad historical observation');
    seen.add(minute);return q;
   });
   const hash=digest(JSON.stringify([pair,address,start,quotes]));
   tapes.push(Object.freeze({start,quotes:Object.freeze(quotes),pair,address,hash}));
  }
 }
 return tapes;
}
export const pool=Object.freeze([...legacy,...marketsFrom(JSON.parse(readFileSync(new URL('./markets.json',import.meta.url),'utf8')))]);
