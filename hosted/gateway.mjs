import { randomBytes } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { Rounds, Rule } from '../app/server/rounds.mjs';
import { verifyReceipt } from '../app/server/draw.mjs';
import { digest } from '../app/server/pool.mjs';

// Only this small capped demo uses a single versioned snapshot. SQLite is a
// request-local rules engine, never the source of persistence on Vercel.
const empty=()=>({games:{},pending:{},rate:[]});
const fail=(message,status)=>{throw new Rule(message,status)};
const fields={create:['name','size','nonce','mode'],rematch:['nonce'],start:['name'],next:['leg'],sell:['leg'],check:[]};
const day=86400000;
async function change(store,fn){
 for(let n=0;n<9;n++){
  const {state,etag}=await store.read();const s=state??empty();
  const result=fn(s);
  if(result.noWrite||await store.save(s,etag))return result.value;
  await delay(18+n*20+Math.random()*40);
 }
 fail('The group is busy. Try again.',503);
}
function open(state,clock,draw){
 const engine=new Rounds({clock,draw});
 const add=engine.db.prepare('INSERT INTO games VALUES(?,?,?)');
 const sig=engine.db.prepare('INSERT INTO draws VALUES (?)');
 for(const {body,request} of Object.values(state.games)){
  add.run(body.id,request,JSON.stringify(body));sig.run(body.proof.fulfill);
 }
 return engine;
}
async function create({store,clock,draw},who,client,input,parent){
 const key=parent?'next:'+parent:digest(who+':'+input.nonce);
 const token=randomBytes(16).toString('hex');let reserved=false,reason;
 const initial=(await store.read()).state??empty();
 // Rounds validates seats, mode, names, replay eligibility and idempotency
 // before invoking draw. Never sign inside an optimistic retry loop.
 const games=open(initial,clock,async commitment=>{
  try{
   await change(store,s=>{
    const now=clock();
    if(Object.values(s.games).some(g=>g.request===key)||s.pending[key]?.until>now)fail('Already drawing. Check again shortly.',503);
    s.rate=s.rate.filter(x=>now-x.at<3600000);
    if(s.rate.filter(x=>x.client===client||x.who===who).length>=8||s.rate.length>=24||s.rate.filter(x=>now-x.at<60000).length>=5)fail('Invite limit reached. Try again later.',429);
    for(const [k,p] of Object.entries(s.pending))if(p.until<=now)delete s.pending[k]; const existing=Object.values(s.games).find(g=>g.request===key);if(existing&&now<existing.body.deadline)return {};
    for(const [k,g] of Object.entries(s.games))if(g.body.deadline+6*day<now)delete s.games[k];
    s.pending[key]={token,until:now+120000};s.rate.push({client,who,at:now});return {};
   });reserved=true;
   const proof=await draw(commitment);
   if(proof.network!=='devnet')throw Error('Not devnet');return proof;
  }catch(e){if(e instanceof Rule)reason=e;throw e}
 });
 try{
  const view=await games.create(who,{...input,parent});
  if(!reserved)return view;
  const body=games.read(view.id);
  return await change(store,s=>{
   if(s.pending[key]?.token!==token||s.games[view.id]||Object.values(s.games).some(g=>g.body.proof.fulfill===body.proof.fulfill))fail('Draw already reserved.',503);
   if(parent){const old=s.games[parent]?.body;if(!old||old.rematch)fail('Refresh the previous result.',409);old.rematch=view.id;}
   s.games[view.id]={request:key,body};delete s.pending[key];return {value:view};
  });
 }catch(e){throw reason??e}finally{games.close()}
}
async function parse(req,action){
 if(!/^application\/json(?:;|$)/i.test(req.headers.get('content-type')||''))fail('Use JSON.',415);
 const text=await req.text();if(text.length>2048)fail('Request too large.',413);
 let obj;try{obj=JSON.parse(text)}catch{fail('Invalid form.',400)}
 if(!obj||typeof obj!=='object'||Array.isArray(obj)||Object.keys(obj).some(k=>!fields[action].includes(k)))fail('Unexpected field.',400);
 if(['create','rematch'].includes(action)&&(typeof obj.nonce!=='string'||!/^[a-f0-9]{64}$/.test(obj.nonce)))fail('Missing request ID.',400);
 return obj;
}
export function gateway({store,html,origin,draw,clock=Date.now}){
 return async function handler(req){
  const headers=new Headers({'cache-control':'private, no-store','referrer-policy':'no-referrer','x-content-type-options':'nosniff','content-security-policy':"default-src 'self' data:; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self' data:; base-uri 'none'; frame-ancestors 'none'"});
  const json=(v,status=200)=>Response.json(v,{status,headers});
  try{
   const u=new URL(req.url);let path=u.pathname;
   if(path==='/api/handle')path='/'+(u.searchParams.get('route')??'');
   const sid=/(?:^|;\s*)__Host-bme=([a-f0-9]{64})(?=;|$)/.exec(req.headers.get('cookie')||'')?.[1];
   if(req.method==='GET'&&(path==='/new'||path.startsWith('/play/'))){
    if(!sid)headers.set('set-cookie',`__Host-bme=${randomBytes(32).toString('hex')}; Path=/; Secure; HttpOnly; SameSite=Lax`);
    headers.set('content-type','text/html; charset=utf-8');return new Response(html,{headers,status:path==='/new'||/^\/play\/[a-f0-9]{32}$/.test(path)?200:404});
   }
   const m=/^\/api\/games(?:\/([a-f0-9]{32})(?:\/(start|sell|next|rematch|check))?)?$/.exec(path);
   if(!m)fail('No such game.',404);
   if(!sid)fail('Open the invite with cookies enabled.',401);
   const who=digest('guest:'+sid),id=m[1],action=m[2]||(id?'view':'create');
   if(req.method!==(action==='view'?'GET':'POST'))fail('Invalid action.',405);
   if(action!=='view'&&(req.headers.get('origin')!==origin||u.origin!==origin))fail('Use the original link.',403);
   const input=action==='view'?{}:await parse(req,action);
   if(action==='create'||action==='rematch'){
    const client=digest((req.headers.get('x-vercel-forwarded-for')||req.headers.get('x-real-ip')||sid).split(',')[0].trim()+':'+Math.floor(clock()/day));
    return json(await create({store,clock,draw},who,client,input,id));
   }
   const received=clock();
   const result=await change(store,s=>{
    const row=s.games[id];if(!row)fail('This invite doesn’t exist.',404);
    const games=open({games:{[id]:row}},action==='sell'?()=>received:clock,()=>{throw Error('unexpected draw')});
    try{
     if(action==='view'||action==='check')return {noWrite:true,value:games.view(id,who)};
     const value=games[action](id,who,action==='start'?input:input.leg);
     const updated=games.read(id);const noWrite=JSON.stringify(row.body)===JSON.stringify(updated);row.body=updated;return {value,noWrite};
    }finally{games.close()}
   });
   if(action==='check'){
    if(result.state!=='result')fail('Round still sealed.',403);
    return json({verified:await verifyReceipt(result)});
   }
   return json(result);
  }catch(e){if(e instanceof Rule)return json({error:e.message},e.status);
   console.error('Game service unavailable',e?.name==='BlobError'?'storage':'server');return json({error:'Connection interrupted. Try again.'},503);}
 };
}
