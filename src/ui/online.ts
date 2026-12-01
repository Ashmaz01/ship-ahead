import './lobby.css';
import { showFinale } from './finale';
import { LEVELS, SCHOOL_LABEL, selectedBands, promptKey } from '../rules/school';
import type BoardScene from '../scenes/BoardScene';
import type { GameEvent, GameState } from '../rules/game';
import { DIFFICULTY, TYPE_LABEL, type QuestionType, POWER_LABEL, type Difficulty } from '../rules/config';
import { CREW } from './crew';
import { zoomButtons, avatar, esc } from './html';
import { unlockAudio, syncMusic, sound, volumeControls } from '../sound';

interface Room {
  id:string; seat:number; rev:number; token?:string;
  members:Array<{name:string;color:string}>;
  game:GameState|null; events:GameEvent[]; ranks:Array<{id:number;rank:number}>;
  settings:{schoolLevel?:string;schoolLevels?:string[];weather:string;matchMinutes:number;timer:boolean;chooseTimer?:boolean;qtypes:QuestionType[];difficulty:Difficulty}; deadline:number;questionEnd:number;serverNow:number;feedback:string;ended:string;
}
interface Options {
  board:BoardScene; layer:HTMLElement; hud:HTMLElement; settings:Room['settings']; exit:()=>void;
  conditions:(room:Room)=>void; dice:(value:number,actor:string)=>Promise<void>;
}
export function openOnline(o:Options){
  const {layer,board,hud}=o;
  hud.hidden=true;
  let code=new URLSearchParams(location.search).get('room')?.toUpperCase()||'';
  let token=code?localStorage.getItem('ship.room.'+code)||'':'';
  let room:Room|null=null, running=true, pending=false, error='', offset=0;
  let interval=0;
  const host={...o.settings, schoolLevels:selectedBands(o.settings.schoolLevels??o.settings.schoolLevel)};
  let paintedRevision=-1, clockRequest=false;
  async function startVisibleClock(){
    const current=room;
    if(!running || clockRequest || document.hidden || !current?.game?.setup.timer || current.questionEnd ||
        current.rev!==paintedRevision || current.game?.phase!=='question' || current.seat!==current.game.current)return;
    clockRequest=true;
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),8000);
    try {
      const response=await fetch('/api/rooms/'+current.id,{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},
        body:JSON.stringify({action:'ready',rev:current.rev}),signal:controller.signal});
      if(response.ok){
        const result=await response.json();
        if(room?.rev===result.rev && room && result.questionEnd){
          room.questionEnd=result.questionEnd;updateClock();
        }
      }
    }catch { /* Retry on the next poll when the connection returns. */ }
    finally {clearTimeout(timeout);clockRequest=false;}
  }
  function readHost(form:FormData){
    host.schoolLevels=LEVELS.filter(level=>form.getAll('level').includes(level));
    host.difficulty=String(form.get('difficulty')) as Difficulty;
    host.matchMinutes=Number(form.get('minutes'));
    host.qtypes=(Object.keys(TYPE_LABEL) as QuestionType[]).filter(t=>form.getAll('format').includes(t));
    host.chooseTimer=form.get('timer')==='choose';host.timer=form.get('timer')!=='off';
  }
  let recent:string[]=[];
  try {
    const saved=JSON.parse(localStorage.getItem('ship.room.questions')||'[]');
    if(Array.isArray(saved))recent=saved.filter(x=>typeof x==='string').slice(-100);
  } catch { /* Empty history on first use or after storage cleanup. */ }
  function remember(prompt:string){
    const key=promptKey(prompt);
    recent=[...recent.filter(id=>id!==key),key].slice(-100);
    try {localStorage.setItem('ship.room.questions',JSON.stringify(recent));} catch {}
  }
  async function availableAvatars(){
    const codeField=layer.querySelector<HTMLInputElement>('input[name=code]');
    const select=layer.querySelector<HTMLSelectElement>('select[name=color]');
    if(!codeField||!select)return;
    const id=codeField.value.trim().toUpperCase();
    for(const option of select.options)option.disabled=false;
    if(!/^[A-F0-9]{8}$/.test(id))return;
    try{
      const r=await fetch('/api/rooms/'+id,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'avatars'})});
      if(!r.ok)return;
      const {taken}=await r.json();
      if(!select.isConnected||codeField.value.trim().toUpperCase()!==id||!Array.isArray(taken))return;
      for(const option of select.options)option.disabled=taken.includes(option.value);
      if(select.selectedOptions[0]?.disabled)select.value=Array.from(select.options).find(o=>!o.disabled)?.value||'';
    }catch { /* Joining still checks the reservation on the server. */ }
  }
  function leave(){
    window.ResultBanner?.setVisible(false);
    running=false;clearInterval(interval);
    history.replaceState({},'',location.pathname);layer.onclick=null;layer.onsubmit=null;layer.oninput=null;o.exit();
  }
  async function send(action:string,extra:Record<string,unknown>={}){
    if(pending||!running)return;
    pending=true;
    const entry=layer.querySelector<HTMLFormElement>('[data-join]');
    const submit=entry?.querySelector<HTMLButtonElement>('button[type=submit]');
    const notice=layer.querySelector<HTMLElement>('[data-status]');
    if(submit)submit.disabled=true;
    if(entry && notice)notice.textContent=action==='create'?'Creating your lobby…':'Joining the lobby…';
    const controller=new AbortController();
    const timeout=window.setTimeout(()=>controller.abort(),15000);
    try{
      const response=await fetch('/api/rooms'+(code?'/'+encodeURIComponent(code):''),{signal:controller.signal,method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({action,rev:room?.rev,waitForDisplay:action==='roll'||action==='power',...extra})});
      const data=await response.json().catch(()=>{throw new Error('The lobby server is unavailable. Please try again.');});
      if(!response.ok)throw new Error(data.error||'Connection interrupted.');
      if(!running)return;
      const before=room;room=data as Room;code=room.id;
      offset=room.serverNow-Date.now();error='';
      if(room.token){token=room.token;localStorage.setItem('ship.room.'+code,token);history.replaceState({},'',location.pathname+'?room='+code);}
      if(!before || room.rev!==before.rev){
        if(room.game){
          if(before?.game&&room.rev===before.rev+1){
            const roll=room.events.find(e=>e.type==='roll');
            if(roll?.type==='roll'){
              await o.dice(roll.value, roll.playerId===room.seat?'You':room.game.players[roll.playerId].name);
            }
            if(room.events.some(e=>e.type==='move'||e.type==='lavaHit'))layer.innerHTML='';
            await board.play(room.events);
          }
          board.setup(room.game,before?.game ? board.zoomLevel : 3);
          if(room.game.pending)remember(room.game.pending.question.prompt);

        }
        draw();
        if(room.game?.phase==='question' && room.seat===room.game.current){
          const rev=room.rev;
          requestAnimationFrame(()=>requestAnimationFrame(()=>{
            if(running && room?.rev===rev && layer.querySelector('[data-online=answer], [data-answer]')){
              paintedRevision=rev;void startVisibleClock();
            }
          }));
        }
      }
      updateClock();
    }catch(e){
      error=controller.signal.aborted?'The lobby server took too long. Please try again.':e instanceof Error?e.message:'Connection interrupted.';
      if(action==='join')void availableAvatars();
      const status=layer.querySelector('[data-status]');if(status)status.textContent=error;
    }finally{clearTimeout(timeout);pending=false;if(submit)submit.disabled=false;}
  }
  function updateClock(){
    if(!room?.game||room.game.phase==='over')return;
    o.conditions({...room,serverNow:Date.now()+offset});
    const q=layer.querySelector('[data-seconds]');
    if(q&&room.questionEnd)q.textContent=Math.max(0,Math.ceil((room.questionEnd-Date.now()-offset)/1000))+'s';
  }
  const status=()=>'<p role="status" data-status>'+esc(error)+'</p>';
  let joining=Boolean(code), draftName='', draftColor='';
  function draw(){
    if(!room){
      layer.innerHTML=`<section class="screen setup room-entry"><h1>${joining?'Join a lobby':'Create a lobby'}</h1>
      <nav class="setup-tabs" aria-label="Lobby mode"><button type="button" class="chip" aria-pressed="${!joining}" data-online="host">Host</button><button type="button" class="chip" aria-pressed="${joining}" data-online="join-mode">Join</button></nav><form data-join>
      <label>Your name <input name="name" maxlength="18" required autocomplete="nickname" value="${esc(draftName)}"></label>
      <label>Avatar <select name="color">${CREW.map(m=>`<option value="${m.color}" ${m.color===draftColor?'selected':''}>${m.name}</option>`).join('')}</select></label>
      ${joining?`<label>Room code <input name="code" maxlength="8" required autocomplete="off" autocapitalize="characters" placeholder="Code from the host" value="${esc(code)}"></label>`:`
      <fieldset><legend>School levels</legend><div class="level-grid">${LEVELS.map(level=>`<label><input type="checkbox" name="level" value="${level}" ${host.schoolLevels.includes(level)?'checked':''}>${SCHOOL_LABEL[level]}</label>`).join('')}</div></fieldset>
      <div class="room-settings"><label>Difficulty<select name="difficulty">${Object.keys(DIFFICULTY).map(d=>`<option value="${d}" ${d===host.difficulty?'selected':''}>${d[0].toUpperCase()+d.slice(1)}</option>`).join('')}</select></label>
      <label>Match timer<select name="minutes">${[0,5,10,15].map(n=>`<option value="${n}" ${n===host.matchMinutes?'selected':''}>${n?n+' min':'Off'}</option>`).join('')}</select></label></div>
      <fieldset><legend>Question formats</legend><div class="level-grid">${(Object.keys(TYPE_LABEL) as QuestionType[]).map(t=>`<label><input type="checkbox" name="format" value="${t}" ${host.qtypes.includes(t)?'checked':''}>${TYPE_LABEL[t]}</label>`).join('')}</div></fieldset>
      <label>Question timer<select name="timer">${['off','on','choose'].map(mode=>`<option value="${mode}" ${mode===(host.chooseTimer?'choose':host.timer?'on':'off')?'selected':''}>${mode==='choose'?'Choose each turn':mode==='on'?'On for everyone':'Off'}</option>`).join('')}</select></label>`}
      <button class="btn-primary" type="submit">${joining?'Join lobby':'Create lobby'}</button></form>${status()}<button data-online="leave" class="btn-secondary">Back</button></section>`;
      if(joining)void availableAvatars();
      return;
    }
    const me=room.seat,g=room.game;
    if(!g){
      const invite=location.hostname==='shipahead.ashmaz.app'?code:location.origin+location.pathname+'?room='+code;
      layer.innerHTML=`<section class="screen setup room-lobby"><h1>Ferry crew</h1><h2>Room ${esc(code)}</h2><p>Math · ${selectedBands(room.settings.schoolLevels??room.settings.schoolLevel).map(b=>SCHOOL_LABEL[b]).join(' + ')} · ${esc(room.settings.difficulty)} · ${room.settings.matchMinutes?room.settings.matchMinutes+' min match':'No match timer'} · ${room.settings.chooseTimer?'Timer chosen each turn':room.settings.timer?DIFFICULTY[room.settings.difficulty].seconds+'s per question':'No question timer'} · ${room.settings.qtypes.map(t=>TYPE_LABEL[t]).join(', ')}</p>
      <label>${invite===code?'Room code to share':'Invitation link'} <input readonly value="${esc(invite)}"></label><button class="btn-secondary" data-online="share">Share invite</button>
      <div class="list">${room.members.map((m,i)=>`<div>${avatar(m.color)} ${esc(m.name)}${i===0?' · Host':''}</div>`).join('')}</div>
      ${me===0?`<button class="btn-primary" data-online="start" ${room.members.length<2?'disabled':''}>Start race</button>`:'<p>Waiting for the host to start.</p>'}
      ${status()}<button class="btn-secondary" data-online="leave">Leave room</button></section>`;return;
    }
    if(g.phase==='over'){
      o.conditions(room);
      showFinale(layer, room.ranks.map(({id,rank})=>({player:g.players[id],rank})), '<button class="btn-primary" data-online="leave">Return to setup</button>');
      return;
    }
    const p=g.players[g.current],mine=me===g.current,q=g.pending?.question;
    const answerEvent=room.events.find(e=>e.type==='answer');
    const feedback=answerEvent?.type==='answer'
      ? (answerEvent.playerId===me?'You':g.players[answerEvent.playerId].name)+(answerEvent.correct?' answered correctly.':' missed the question.')+' Answer: '+answerEvent.answer
      : room.feedback;
    layer.innerHTML=`<div class="net-top">${avatar(p.color)}<strong>${mine?'Your turn':esc(p.name)+'’s turn'}</strong> · ${p.points} pts ${zoomButtons(board.zoomLevel)}</div>
    <section class="net-panel">${feedback?`<p role="status">${esc(feedback)}</p>`:''}
    ${q?`<small>${q.band?SCHOOL_LABEL[q.band]:'Math'}</small><h2>${esc(q.prompt)}</h2><span data-seconds></span>${q.choices?q.choices.map((v,i)=>`<button data-online="answer" data-value="${i}" ${mine?'':'disabled'}>${esc(v)}</button>`).join(''):mine?'<form data-answer><label>Your answer<input name="response" required placeholder="Type your answer"></label><button>Check answer</button></form>':''}`:
    mine?`${p.powers.map(power=>`<button data-online="power" data-value="${power}">${POWER_LABEL[power]}</button>`).join('')}
    ${p.powers.includes('pushback')?`<select aria-label="Push back target" data-target>${g.players.filter(x=>!x.boarded&&x.id!==me).map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select>`:''}
    ${room.settings.chooseTimer?'<label><input type="checkbox" data-turn-clock checked> Time this question</label>':''}
    <button class="btn-primary" data-online="roll">Roll dice</button>`:`<p>Watching ${esc(p.name)}’s turn</p>`}
    <details><summary>Crew &amp; sound</summary><p>${g.players.map(x=>esc(x.name)+' · '+x.points+' pts').join(' / ')}</p>
    <label><input type="checkbox" data-sound="music" ${sound.music?'checked':''}> Music</label>
    <label><input type="checkbox" data-sound="effects" ${sound.effects?'checked':''}> Sound effects</label>${volumeControls()}</details>${status()}</section>`;
  }
  layer.oninput=e=>{if((e.target as HTMLInputElement).name==='code')void availableAvatars();};
  layer.onchange=e=>{const t=e.target as HTMLInputElement;if(t.dataset.sound==='music'||t.dataset.sound==='effects'){sound[t.dataset.sound]=t.checked;syncMusic();}};
  layer.onsubmit=e=>{
    e.preventDefault();const form=e.target as HTMLFormElement;const data=new FormData(form);unlockAudio();
    if(form.hasAttribute('data-answer'))void send('answer',{value:String(data.get('response'))});
    else{if(!joining){
      readHost(data);
      if(!host.qtypes.length){const status=layer.querySelector('[data-status]');if(status)status.textContent='Select at least one question format.';return;}
      if(!host.schoolLevels.length){const status=layer.querySelector('[data-status]');if(status)status.textContent='Select at least one school level.';return;}
    }
    code=joining?String(data.get('code')||'').trim().toUpperCase():'';if(joining&&!code){const msg=layer.querySelector('[data-status]');if(msg)msg.textContent='Enter the code from your host.';return;}token=localStorage.getItem('ship.room.'+code)||'';void send(code?'join':'create',{...host,recent,name:data.get('name'),color:data.get('color')});}
  };
  layer.onclick=async e=>{
    const zoom=(e.target as Element).closest<HTMLButtonElement>('[data-zoom]');
    if(zoom){board.zoomLevel=Number(zoom.dataset.zoom);zoom.parentElement!.outerHTML=zoomButtons(board.zoomLevel);return;}
    const btn=(e.target as Element).closest<HTMLElement>('[data-online]');if(!btn)return;
    const action=btn.dataset.online!;
    if(action==='host'||action==='join-mode'){
      if(pending)return;
      const form=layer.querySelector<HTMLFormElement>('[data-join]');
      if(!form)return;
      const values=new FormData(form);
      if(!joining)readHost(values);
      draftName=String(values.get('name')||'');draftColor=String(values.get('color')||'');
      code=String(values.get('code')||'').trim().toUpperCase();
      joining=action==='join-mode';error='';draw();return;
    }
    if(action==='leave')return leave();
    if(action==='share'){
      const text=location.hostname==='shipahead.ashmaz.app'
        ? 'Open Ship Ahead → Play Online → Join and enter '+code
        : location.href;
      try{if(navigator.share)await navigator.share({title:'Join my Ship Ahead crew',text});else await navigator.clipboard.writeText(text);}
      catch{(layer.querySelector('input[readonly]') as HTMLInputElement)?.select();}
      return;
    }
    unlockAudio();
    void send(action,action==='roll'?{timed:layer.querySelector<HTMLInputElement>('[data-turn-clock]')?.checked??true}:action==='answer'?{value:Number(btn.dataset.value)}:action==='power'?{power:btn.dataset.value,target:Number(layer.querySelector<HTMLSelectElement>('[data-target]')?.value)}:{});
  };
  draw();
  if(token&&code)void send('poll');
  interval=window.setInterval(()=>{if(room){updateClock();void startVisibleClock();if(room.game?.phase!=='over')void send('poll');}},1000);
}
