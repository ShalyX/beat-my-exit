import { DatabaseSync } from 'node:sqlite';
import { randomBytes } from 'node:crypto';
import { digest, pool } from './pool.mjs';
import { prepare, sequence, history, verifyReceipt, localDraw } from './draw.mjs';

import { standings } from './series.mjs';
import { advance } from './reputation.mjs';
const DAY=86400000, LIMIT=30000;
export class Rule extends Error{constructor(message,status=409){super(message);this.status=status;}}
const fail=(msg,status)=>{throw new Rule(msg,status)};
function alias(str){
 const name=typeof str==='string'?str.trim():'';
 if(!/^[a-zA-Z0-9][a-zA-Z0-9_]{0,11}$/.test(name)||/^you$/i.test(name))fail('Use 1–12 letters or numbers. Pick a name other than You.',400);
 return name;
}
function player(r,who){return r.seats.find(x=>x.who===who)}
const lengthOf=r=>r.mode==='gauntlet'?3:1;
const legOf=s=>1+(s.past?.length??0);
const done=(s,now)=>s.at!==null && now>=s.at+LIMIT;
function stamp(r,now){
 const started=r.seats.filter(x=>x.at!==null);
 const closed=(started.length===r.size||now>=r.deadline)&&started.every(x=>done(x,now)&&(legOf(x)===lengthOf(r)||now>=r.deadline));
 return {started,closed};
}
const tick=(seat,now)=>Math.min(30,Math.max(0,Math.floor((now-seat.at)/1000)));
function freeAfter(r,tapes){
 const excluded=new Set([...r.excluded,...tapes.map(x=>x.hash)]);
 const free=pool.filter(x=>!excluded.has(x.hash));
 return new Set(free.map(x=>x.pair)).size<lengthOf(r)?0:free.length;
}
function scored(r,tape,index){
 const rows=r.seats.flatMap((seat,i)=>{
  if(seat.at===null||legOf(seat)!==lengthOf(r))return [];
  const t=(index===lengthOf(r)-1?seat.sale:seat.past[index])??30;
  return [{name:seat.name,seat:i+1,t,q:tape.quotes[t]}];
 }).sort((x,y)=>y.q-x.q||x.seat-y.seat);
 for(const row of rows)row.rank=1+rows.findIndex(a=>a.q===row.q);
 return {...history(tape),rows};
}
// Recompute closed results without mutating counters on refresh. Only a new
// verified rematch carries the previous game's private snapshot forward.
function finish(r,tapes){
 const legs=tapes.map((t,i)=>scored(r,t,i));
 const board=legs.length===3?standings(legs.map(l=>l.rows)):legs[0].rows;
 return {legs,board,stats:advance(r.priorStats,r.seats,legs,board)};
}
function publicView(r,who,now){
 const {id,size,deadline,commitment}=r;
 if(!r.proof)fail('The draw is not confirmed. No clock has started.',503);
 const me=player(r,who),{closed,started}=stamp(r,now);
 const base={id,size,deadline,commitment,host:r.seats[0].name,count:started.length,network:r.proof.network,mode:r.mode,length:lengthOf(r)};
 if(!me||me.at===null){
  if(now>=deadline||closed)return {...base,state:'closed'};
  if(!me&&r.seats.length>=size)return {...base,state:'full'};
  const defender=r.priorStats?.find(x=>x.who===r.seats[0].who&&x.title==='king');
  if(defender)base.defendingWins=defender.wins;
  return me?{...base,state:'ready',name:me.name}:{...base,state:'invite'};
 }
 const leg=legOf(me),t=tick(me,now), tapes=sequence(r), tape=tapes[leg-1], sold=me.sale??(t===30?30:null);
 const view={...base,leg,pair:tape.pair,name:me.name,tick:t,quotes:tape.quotes.slice(0,t+1),sold,auto:sold===30};
 if(t===30&&leg<base.length)return {...view,state:now>=deadline?'incomplete':'break'};
 if(!closed)return {...view,state:t===30?'waiting':'live',nextMs:1000-((now-me.at)%1000)};
 const {legs,board,stats}=finish(r,tapes);
 const out={...view,...legs.at(-1),state:'result',salt:r.salt,table:r.table,previous:r.previous,proof:r.proof,rematch:r.rematch??null,remaining:freeAfter(r,tapes)};
 if(base.length===3)Object.assign(out,{legs,series:board,incomplete:started.length-out.rows.length});
 out.reputations=stats.filter(s=>s.title).map(({seat,title,wins})=>title==='king'?{seat,title,wins}:{seat,title});
 return out;
}
// One local writer. All reads and mutations that affect a decision run synchronously in
// SQLite transactions. Slow program execution is never inside a game clock transaction.
export class Rounds{
 constructor({path=':memory:',clock=Date.now,draw=localDraw}={}){
  this.db=new DatabaseSync(path);this.clock=clock;this.draw=draw;
  this.db.exec(`PRAGMA busy_timeout=3000; PRAGMA journal_mode=WAL;
   CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY,request TEXT UNIQUE,body TEXT NOT NULL);
   CREATE TABLE IF NOT EXISTS draws(signature TEXT PRIMARY KEY);`);
 }
 close(){this.db.close();}
 atomic(fn){this.db.exec('BEGIN IMMEDIATE');try{const v=fn();this.db.exec('COMMIT');return v}catch(e){this.db.exec('ROLLBACK');throw e}}
 read(id){const record=this.db.prepare('SELECT body FROM games WHERE id=?').get(id);if(!record)fail('This invite doesn’t exist.',404);return JSON.parse(record.body)}
 save(r){this.db.prepare('UPDATE games SET body=? WHERE id=?').run(JSON.stringify(r),r.id)}
 async create(who,{name,size,nonce,parent,mode='quick'}){
  if(!/^[a-f0-9]{64}$/.test(nonce))fail('Missing request ID.',400);
  const now=this.clock();let prior=null;
  if(parent){
   prior=this.read(parent); const seat=player(prior,who);
   if(!prior.proof||!seat||seat.at===null||!stamp(prior,now).closed)fail('Finish the round before a rematch.');
   if(legOf(seat)!==lengthOf(prior))fail('Complete all markets first.');
   mode=prior.mode??'quick';
   if(prior.rematch)return this.view(prior.rematch,who);
   name=seat.name;size=prior.size;
  }
  if(!['quick','gauntlet'].includes(mode))fail('Unknown game mode.',400);
  name=alias(name);if(!Number.isInteger(size)||size<2||size>5)fail('Pick 2 to 5 players.',400);
  const request=prior?'next:'+prior.id:digest(who+':'+nonce);
  const existing=this.db.prepare('SELECT id FROM games WHERE request=?').get(request);
  if(existing)return this.view(existing.id,who);
  const played=prior?sequence(prior):[];
  if(prior&&!freeAfter(prior,played))fail('You played every chart available for this mode.');
  const excluded=prior?[...prior.excluded,...played.map(x=>x.hash)]:[];
  if(excluded.length>=pool.length)fail('You played every chart in this set.');
  const id=randomBytes(16).toString('hex');
  const game={id,size,excluded,seats:[{who,name,at:null,sale:null}],...prepare(id,size,excluded,mode,played.at(-1)?.pair??null)};
  if(prior)game.priorStats=finish(prior,played).stats;
  this.db.prepare('INSERT INTO games VALUES(?,?,?)').run(id,request,JSON.stringify(game));
  try{
   game.proof=await this.draw(game.commitment);
   const legs=sequence(game).map(history);
   if(!await verifyReceipt({...game,...legs.at(-1),legs}))throw Error('Unverified proof');
   game.deadline=this.clock()+DAY;
   this.atomic(()=>{
    this.db.prepare('INSERT INTO draws VALUES (?)').run(game.proof.fulfill);
    this.save(game);
    if(prior){prior.rematch=id;this.save(prior);}
   });
  }catch{fail('Couldn’t verify the draw. No clock has started.',503)}
  return this.view(id,who);
 }
 view(id,who){return publicView(this.read(id),who,this.clock())}
 start(id,who,{name}){
  return this.atomic(()=>{
   const now=this.clock(),r=this.read(id);let seat=player(r,who);
   if(!r.proof)fail('Draw not confirmed.',503);
   if(seat&&seat.at!==null)return publicView(r,who,now);
   if(now>=r.deadline)fail('This round is closed.');
   if(!seat){
    if(r.seats.length>=r.size)fail('This group is full.');
    name=alias(name);
    if(r.seats.some(s=>s.name.toLowerCase()===name.toLowerCase()))fail('That name is taken. Pick another.');
    seat={who,name,sale:null};r.seats.push(seat);
   }
   seat.at=now;this.save(r);return publicView(r,who,now);
  });
 }
 next(id,who,leg){
  return this.atomic(()=>{
   const r=this.read(id),now=this.clock(),me=player(r,who);
   if(!me||me.at===null||!r.proof)fail('Start the round first.');
   if(now>=r.deadline)fail('This round is closed.');
   if(leg!==legOf(me)||!done(me,now)||leg>=lengthOf(r))fail('Finish the current market first.');
   (me.past??=[]).push(me.sale??30);me.sale=null;me.at=now;
   this.save(r);return publicView(r,who,now);
  });
 }
 sell(id,who,leg){
  return this.atomic(()=>{
   const now=this.clock(),r=this.read(id),me=player(r,who);
   if(!me||me.at===null)fail('Start the round first.');
   if((lengthOf(r)>1||leg!==undefined)&&leg!==legOf(me))fail('Wrong market. Reopen the invite.');
   if(me.sale!==null)fail('Your exit is locked.');
   if(tick(me,now)>=30)fail('The clock closed.');
   me.sale=tick(me,now);this.save(r);return publicView(r,who,now);
  });
 }
}