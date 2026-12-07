import {createServer} from 'node:http';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import worker from '../dist/server/index.js';
export function simulator(){
 const sql=new DatabaseSync(':memory:');
 sql.exec(readFileSync(new URL('../drizzle/0000_phasepair.sql', import.meta.url),'utf8'));
 return {sql,db:{prepare(query){
  return {bind(...args){
   const stat=sql.prepare(query);
   return {async run(){return {meta:stat.run(...args)}},async first(){return stat.get(...args)??null}};
  }};
 }}};
}
if(process.argv[1]?.endsWith('local.mjs')){
 const {db}=simulator();
 const server=createServer(async(req,res)=>{
  try{
   const url='http://127.0.0.1:'+server.address().port+req.url;
   const data=[];
   for await(const b of req)data.push(b);
   const reply=await worker.fetch(new Request(url,{method:req.method,headers:req.headers,body:data.length?Buffer.concat(data):undefined}),{DB:db});
   res.writeHead(reply.status,Object.fromEntries(reply.headers.entries()));
   res.end(Buffer.from(await reply.arrayBuffer()));
  }catch{res.writeHead(500);res.end()}
 });
 server.listen(Number(process.env.PORT??8080),'127.0.0.1',()=>console.log(server.address()));
}

