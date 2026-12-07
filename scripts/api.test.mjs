import {test} from 'node:test';
import assert from 'node:assert/strict';
import worker from '../dist/server/index.js';
import {simulator} from './local.mjs';

const base='http://phasepair.test';
function client(env){
 return (route,input={},key=undefined,origin=base)=>worker.fetch(new Request(base+'/api/'+route,{method:'POST',headers:{'content-type':'application/json',origin,...(key?{authorization:'Bearer '+key}:{})},body:JSON.stringify(input)}),env);
}

test('world-shared storage: one join race, token isolation, room expiry',async()=>{
 const {db,sql}=simulator();
 const req=client({DB:db});
 const made=await req('create');assert.equal(made.status,200);
 const {code,key}=await made.json();
 assert.match(code,/^\d{6}$/);assert.match(key,/^[\w-]{32}$/);
 const state=sql.prepare('SELECT state FROM pp_rooms WHERE code=?').get(code).state;
 assert.ok(!state.includes(key),'Do not store plaintext seat tokens');
 assert.equal((await req('state',{code},'x'.repeat(32))).status,401);
 const both=await Promise.all([req('join',{code}),req('join',{code})]);
 assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
 const guest=await both.find(r=>r.ok).json();
 let data=await (await req('act',{code,action:'start'},key)).json();
 assert.equal(data.phase,'ready');
 // Simulate elapsed time rather than sleeping in the DB race test.
 const room=JSON.parse(sql.prepare('SELECT state FROM pp_rooms WHERE code=?').get(code).state);
 room.start=Date.now()-100;room.end=Date.now()+45000;
 sql.prepare('UPDATE pp_rooms SET state=? WHERE code=?').run(JSON.stringify(room),code);
 let role=await(await req('state',{code},key)).json();
 const op=await(await req('state',{code},guest.key)).json();
 assert.ok(role.sequence?.length===3);assert.ok(op.buttons?.length===5);
 assert.equal(Object.hasOwn(op,'sequence'),false);
 assert.equal(Object.hasOwn(role,'buttons'),false);
 for(let i=0;i<3;i++)assert.equal((await req('act',{code,round:op.round,step:i,action:'tap',symbol:role.sequence[i]},guest.key)).status,200);
 role=await(await req('state',{code},key)).json();
 assert.equal(role.score,100);assert.equal(role.role,'operator');assert.equal(Object.hasOwn(role,'sequence'),false);
 sql.prepare('UPDATE pp_rooms SET expires_at=? WHERE code=?').run(Date.now()-100,code);
 assert.equal((await req('state',{code},key)).status,404);
 assert.equal((await req('create')).status,200);
 assert.equal(sql.prepare('SELECT count(*) AS n FROM pp_rooms').get().n,1);
});
test('HTTP resource and malformed/foreign requests',async()=>{
 const {db}=simulator(),req=client({DB:db});
 const p=await worker.fetch(new Request(base),{DB:db});
 assert.equal(p.status,200);assert.match(await p.text(),/Two players. Two screens/);
 assert.equal((await req('create',{},undefined,'https://other.test')).status,403);
 assert.equal((await req('create',[])).status,400);
 assert.equal((await req('create',{input:'x'.repeat(4500)})).status,400);
 assert.equal((await req('nope')).status,404);
 assert.equal((await client({})('create')).status,503);
});

