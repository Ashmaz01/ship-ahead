import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {expect,it,vi} from 'vitest';
import {roomRequest} from './room';

function roomHarness(){
  const sql=new DatabaseSync(':memory:');
  sql.exec(readFileSync('drizzle/0000_rooms.sql','utf8'));
  const db={prepare(q){const s=sql.prepare(q);return {bind(...v){return {first:()=>s.get(...v),run:()=>({meta:s.run(...v)})}}}}};
  async function call(id,token,data){
    const r=await roomRequest(new Request('https://example.test/api/rooms'+(id?'/'+id:''),{method:'POST',headers:{Authorization:'Bearer '+token},body:JSON.stringify(data)}),db);
    return {status:r.status,...await r.json()};
  }
  return {sql,call};
}

it('shares a room, enforces seats, restores a session and skips an offline question with both clocks off',async()=>{
  const {sql,call}=roomHarness();
  const a=await call('','',{name:'Aina',color:'#2DD4BF',subjects:['math'],qtypes:['mcq'],matchMinutes:0});
  expect(a.status).toBe(200);
  expect((await call(a.id,'',{action:'avatars'})).taken).toEqual(['#2DD4BF']);
  expect((await call(a.id,'',{action:'join',name:'Amir',color:'#2DD4BF'})).error).toMatch(/taken/);
  const b=await call(a.id,'',{action:'join',name:'Amir',color:'#60A5FA'});
  expect(b.seat).toBe(1);
  const start=await call(a.id,a.token,{action:'start',rev:b.rev});
  expect(start.game.current).toBe(0);
  expect((await call(a.id,b.token,{action:'roll',rev:start.rev})).status).toBe(409);
  const turn=await call(a.id,a.token,{action:'roll',rev:start.rev});
  expect(turn.game.phase).toBe('question');
  const other=await call(a.id,b.token,{action:'poll'});
  expect(other.game.pending).toEqual(turn.game.pending);
  expect(other.game.pending.question.answerIndex).toBeUndefined();
  vi.useFakeTimers();
  try{
    vi.setSystemTime(Date.now()+31000);
    const skipped=await call(a.id,b.token,{action:'poll'});
    expect(skipped.game.current).toBe(1);
    const back=await call(a.id,a.token,{action:'poll'});
    expect(back.game.players[0].pos).toBe(turn.game.players[0].pos);
    expect(back.game.players[0].points).toBe(0);
  }finally{vi.useRealTimers();sql.close();}
});

it('shares host settings and starts the clock once after the active seat displays the question',async()=>{
  const {sql,call}=roomHarness();
  vi.useFakeTimers();
  try {
    const host=await call('','',{name:'H',color:'#2DD4BF',qtypes:['fill'],schoolLevels:['year46','form45'],difficulty:'hard',timer:true,matchMinutes:5});
    const guest=await call(host.id,'',{action:'join',name:'G',color:'#60A5FA'});
    expect(guest.settings).toMatchObject({schoolLevels:['year46','form45'],difficulty:'hard',timer:true,matchMinutes:5});
    const start=await call(host.id,host.token,{action:'start',rev:guest.rev});
    const rolled=await call(host.id,host.token,{action:'roll',rev:start.rev,waitForDisplay:true});
    expect(rolled.questionEnd).toBe(0);
    vi.setSystemTime(Date.now()+6000);
    const ready={action:'ready',rev:rolled.rev};
    expect((await call(host.id,guest.token,ready)).status).toBe(409);
    const visible=await call(host.id,host.token,ready);
    expect(visible.questionEnd).toBe(Date.now()+15000);
    vi.setSystemTime(Date.now()+2000);
    expect((await call(host.id,host.token,ready)).questionEnd).toBe(visible.questionEnd);
    expect((await call(host.id,guest.token,{action:'poll'})).questionEnd).toBe(visible.questionEnd);
    vi.setSystemTime(visible.questionEnd+1);
    expect((await call(host.id,guest.token,{action:'poll'})).game.current).toBe(1);
  } finally { vi.useRealTimers();sql.close(); }
});

it('allows the current player to disable only their own question clock in choose mode',async()=>{
  const {sql,call}=roomHarness();
  try{
    const host=await call('','',{name:'H',color:'#2DD4BF',qtypes:['fill'],timer:true,chooseTimer:true});
    const guest=await call(host.id,'',{action:'join',name:'G',color:'#60A5FA'});
    const start=await call(host.id,host.token,{action:'start',rev:guest.rev});
    const q=await call(host.id,host.token,{action:'roll',rev:start.rev,timed:false});
    expect(q.game.setup.timer).toBe(false);
    expect(q.questionEnd).toBe(0);
    expect(q.game.pending.question.type).toBe('fill');
    const next=await call(host.id,host.token,{action:'answer',rev:q.rev,value:'wrong'});
    const timed=await call(host.id,guest.token,{action:'roll',rev:next.rev,timed:true});
    expect(timed.questionEnd).toBeGreaterThan(0);
  }finally{sql.close();}
});
