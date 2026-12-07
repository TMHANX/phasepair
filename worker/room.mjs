
const symbols=['▲','●','◆','■','✦'];
const shuffle=a=>{a=[...a];for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}return a};
function game(now=Date.now,rooms=new Map()){
 const token=()=>randomBytes(24).toString('base64url');
 const KEY_TTL=6000,HOLD_TTL=2700,ROOM_TTL=30*60*1000;
 const error=status=>({status,body:{error:{400:'Invalid request',401:'Session expired',404:'Room not found',409:'Action no longer available',429:'Try again shortly',503:'Room service busy'}[status]}});
 const ok=body=>({status:200,body});
 function advance(r,t){
  if(r.phase==='ready'&&t>=r.start){r.phase='live'}
  if((r.phase==='ready'||r.phase==='live')&&t>=r.end){r.phase='over';r.hold=null}
  if(r.hold&&(t>=r.hold.until||r.seats.some(s=>t-s.seen>=KEY_TTL))){r.hold=null;r.progress=0}
 }
 function next(r){r.round=randomUUID();r.deck=shuffle(symbols);r.solution=shuffle(r.deck).slice(0,3);r.progress=0;r.hold=null}
 function begin(r,t){r.start=t+3000;r.end=r.start+45000;r.phase='ready';r.score=0;r.caller=0;r.wins=0;r.rematch=[false,false];next(r)}
 function project(r,i,t){
  const role=i===r.caller?'caller':'operator', active=r.phase==='live', relay=r.wins>=3;
  return {phase:r.phase,role,readyMs:r.phase==='ready'?Math.max(0,r.start-t):0,
   timeMs:['ready','live'].includes(r.phase)?Math.min(45000,Math.max(0,r.end-t)):0,
   score:r.score,round:r.round,step:r.progress,relay,charged:!!r.hold,
   waitingRematch:r.rematch[i],partnerOnline:r.seats.length===2&&t-r.seats[1-i].seen<KEY_TTL,
   ...(active&&role==='caller'?{sequence:r.solution}:{}),
   ...(active&&role==='operator'?{buttons:r.deck}:{})};
 }
 return function route(path,method,auth,d={}){
  if(!d||typeof d!=='object'||Array.isArray(d))return error(400);
  const t=now();
  for(const [code,r] of rooms)if(t-r.touched>=ROOM_TTL)rooms.delete(code);
  if(path==='/api/create'&&method==='POST'){
   if(rooms.size>=200)return error(503);
   let code;do{code=String(randomInt(100000,1000000))}while(rooms.has(code));
   const key=token();rooms.set(code,{seats:[{key,seen:t}],touched:t,phase:'waiting',score:0,wins:0,caller:0,round:null,progress:0,hold:null,rematch:[false,false]});
   return ok({code,key});
  }
  const r=rooms.get(d.code);if(!r)return error(404);
  if(path==='/api/join'&&method==='POST'){
   if(r.seats.length!==1)return error(409);
   const key=token();r.seats.push({key,seen:t});r.touched=t;r.phase='paired';
   return ok({code:d.code,key});
  }
  const i=r.seats.findIndex(s=>auth===s.key);
  if(i<0)return error(401);
  advance(r,t);r.seats[i].seen=t;r.touched=t;
  if(path==='/api/state'){if(r.phase==='over'&&r.rematch.every(Boolean)&&r.seats.every(s=>t-s.seen<KEY_TTL))begin(r,t);return ok(project(r,i,t))}
  if(path!=='/api/act'||method!=='POST')return error(404);
  if(d.action==='start'&&r.phase==='paired'&&i===0&&t-r.seats[1].seen<KEY_TTL){begin(r,t);return ok(project(r,i,t))}
  if(d.action==='rematch'&&r.phase==='over'){
   r.rematch[i]=true;
   if(r.rematch.every(Boolean)&&r.seats.every(s=>t-s.seen<KEY_TTL))begin(r,t);
   return ok(project(r,i,t));
  }
  if(r.phase!=='live'||d.round!==r.round)return error(409);
  const caller=i===r.caller, relay=r.wins>=3;
  if(['hold','keep','release'].includes(d.action)&&caller&&relay){
   if(d.action==='release'){if(r.hold?.id===d.holdId){r.hold=null;r.progress=0}}
   else if(d.action==='keep'){if(r.hold?.id!==d.holdId)return error(409);r.hold.until=t+HOLD_TTL}
   else if(typeof d.holdId==='string'&&d.holdId.length===36&&!r.hold&&t-r.seats[1-i].seen<KEY_TTL){r.hold={id:d.holdId,until:t+HOLD_TTL};r.progress=0}
   else return error(409);
  }else if(d.action==='tap'&&!caller&&r.deck.includes(d.symbol)&&d.step===r.progress&&t-r.seats[1-i].seen<KEY_TTL&&(!relay||r.hold)){
   if(r.solution[r.progress]===d.symbol){
    r.progress++;
    if(r.progress===3){r.score+=relay?150:100;r.wins=relay?0:r.wins+1;r.caller=1-r.caller;next(r)}
   }else{r.progress=0}
  }else return error(409);
  return ok(project(r,i,t));
 }
}
