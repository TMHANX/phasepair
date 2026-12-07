
const ROUTES=new Set(['/api/create','/api/join','/api/state','/api/act']);
const TTL=30*60*1000, MAX_ROOMS=160;
const sec={'cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','x-frame-options':'DENY','content-security-policy':"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"};
const json=(status,data)=>new Response(JSON.stringify(data),{status,headers:{...sec,'content-type':'application/json; charset=utf-8'}});
const err=(status,msg)=>json(status,{error:msg});
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async s=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s)));
const changes=x=>Number(x?.meta?.changes??0);
async function parseInput(req){
 if(!req.body||req.headers.get('content-type')?.split(';')[0].toLowerCase()!=='application/json')throw Error('format');
 const reader=req.body.getReader(),chunks=[];
 let total=0;
 try{
  while(true){const {done,value}=await reader.read();if(done)break;
   total+=value.length;if(total>4096){await reader.cancel();throw Error('size');}chunks.push(value)}
 }finally{reader.releaseLock()}
 const all=new Uint8Array(total);
 let offset=0;for(const chunk of chunks){all.set(chunk,offset);offset+=chunk.length}
 const parsed=JSON.parse(new TextDecoder().decode(all));
 if(!parsed||Array.isArray(parsed)||typeof parsed!=='object')throw Error('format');
 return parsed;
}
async function createRoom(db,t){
 await db.prepare('DELETE FROM pp_rooms WHERE expires_at <= ?').bind(t).run();
 for(let k=0;k<7;k++){
  const rooms=new Map();
  const result=game(()=>t,rooms)('/api/create','POST',undefined,{});
  const {code,key}=result.body;
  const r=rooms.get(code);
  r.seats[0].key=await hash(key);
  const write=await db.prepare('INSERT OR IGNORE INTO pp_rooms (code, state, rev, expires_at) SELECT ?, ?, 0, ? WHERE (SELECT COUNT(*) FROM pp_rooms WHERE expires_at > ?) < ?').bind(code,JSON.stringify(r),t+TTL,t,MAX_ROOMS).run();
  if(changes(write)>0)return json(result.status,result.body);
  const collision=await db.prepare('SELECT code FROM pp_rooms WHERE code = ?').bind(code).first();
  if(!collision)return err(503,'Rooms are full. Wait a few minutes and try again.');
 }
 return err(503,'Room service is busy. Try again shortly.');
}
async function updateRoom(path,db,code,auth,payload){
 for(let attempt=0;attempt<8;attempt++){
  const now=Date.now();
  const record=await db.prepare('SELECT state, rev, expires_at FROM pp_rooms WHERE code = ? AND expires_at > ?').bind(code,now).first();
  if(!record)return err(404,'Room not found');
  const room=JSON.parse(record.state);
  const rooms=new Map([[code,room]]);
  const seat=room.seats.find(s=>s.key===auth);
  const oldSeen=seat?.seen;
  const result=game(()=>now,rooms)(path,'POST',auth,payload);
  if(result.status!==200)return json(result.status,result.body);
  if(path==='/api/join')room.seats[1].key=await hash(result.body.key);
  if(path==='/api/state'&&seat&&now-oldSeen<1000){
   seat.seen=oldSeen;
   if(JSON.stringify(room)===record.state) return json(result.status,result.body);
  }
  const write=await db.prepare('UPDATE pp_rooms SET state = ?, rev = rev + 1 WHERE code = ? AND rev = ? AND expires_at > ?').bind(JSON.stringify(room),code,record.rev,now).run();
  if(changes(write)>0)return json(result.status,result.body);
 }
 return err(503,'Room service is busy. Try again shortly.');
}
export default {async fetch(req,env){
 const url=new URL(req.url), path=url.pathname;
 if((path==='/'||path==='/index.html')&&req.method==='GET'){
  return new Response(page,{headers:{...sec,'content-type':'text/html; charset=utf-8'}});
 }
 if(req.method!=='POST'||!ROUTES.has(path))return err(404,'Not found');
 if(req.headers.get('sec-fetch-site')==='cross-site'||(req.headers.has('origin')&&req.headers.get('origin')!==url.origin))return err(403,'Unsupported origin');
 let payload;try{payload=await parseInput(req)}catch{return err(400,'Invalid request')}
 try{
  if(!env?.DB)return err(503,'Room storage unavailable');
  // Edge requests may land in different isolates. With no replica/session overrides
  // in the manifest, optimistic revision checks avoid lost updates on the D1 primary.
  if(path==='/api/create')return await createRoom(env.DB,Date.now());
  if(typeof payload.code!=='string'||!/^[1-9]\d{5}$/.test(payload.code))return err(404,'Room not found');
  let auth;
  if(path!=='/api/join'){
   const key=req.headers.get('authorization')?.match(/^Bearer ([A-Za-z0-9_-]{32})$/)?.[1];
   if(!key)return err(401,'Session expired');
   auth=await hash(key);
  }
  return await updateRoom(path,env.DB,payload.code,auth,payload);
 }catch{return err(503,'Room service temporarily unavailable');}
}};

