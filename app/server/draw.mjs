import {randomBytes,randomInt} from 'node:crypto';
import {digest,pool} from './pool.mjs';
const hex=/^[0-9a-f]{64}$/;
export const localDraw=()=>{throw Error('Devnet only')};
export const commit = (id, size, salt, table) => digest(JSON.stringify(['Beat My Exit / 1',id,size,salt,table]));
const bank = new Map(pool.map(t=>[t.hash,t]));
const bind = ({id,size,salt,table,mode,previous}) => mode
 ? digest(JSON.stringify(['Beat My Exit / 2',id,size,mode,previous,salt,table]))
 : commit(id,size,salt,table);
export function prepare(id,size,excluded,mode='quick',previous=null){
 const table=pool.map(t=>t.hash).filter(k=>!excluded.includes(k));
 for (let i=table.length-1;i>0;i--){const j=randomInt(i+1);[table[i],table[j]]=[table[j],table[i]];}
 const salt=randomBytes(32).toString('hex');
 return {table,salt,mode,previous,commitment:bind({id,size,mode,previous,salt,table})};
}
export function sequence(r){
 const {commitment,proof,table,previous,mode}=r;
 if(!hex.test(commitment)||bind(r)!==commitment||proof?.commitment!==commitment||!['localnet','devnet'].includes(proof.network)||!hex.test(proof.randomness)||!table.length||new Set(table).size!==table.length||table.some(h=>!bank.has(h)))throw Error('Mismatch in draw');
 const chosen=[];
 for(let leg=0;leg<(mode==='gauntlet'?3:1);leg++){
  let options=table.map(h=>bank.get(h)).filter(t=>!chosen.some(x=>x.pair===t.pair));
  if(!leg && previous && options.some(t=>t.pair!==previous))options=options.filter(t=>t.pair!==previous);
  if(!options.length)throw Error('Not enough pairs');
  const entropy=leg?digest(`Beat My Exit / leg ${leg+1}:${proof.randomness}`):proof.randomness;
  chosen.push(options[Number(BigInt('0x'+entropy)%BigInt(options.length))]);
 }
 return chosen;
}
export const select=r=>sequence(r)[0];
const same=(t,v)=>t.start===v.source&&t.pair===v.pair&&t.address===v.address&&JSON.stringify(t.quotes)===JSON.stringify(v.quotes);
export const history=t=>({pair:t.pair,address:t.address,source:t.start,quotes:t.quotes});
export async function verifyReceipt(view){
 try{
  const tapes=sequence(view);
  if(!same(tapes.at(-1),view))return false;
  if(tapes.length>1 && (view.legs?.length!==3||tapes.some((t,i)=>!same(t,view.legs[i]))))return false;
  if(view.proof.network==='devnet')return await (await import('../../vrf/devnet.mjs')).verifyDevnet(view.proof);
  return false;
 }catch{return false;}
}
