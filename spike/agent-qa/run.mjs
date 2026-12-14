import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { QUESTIONS, DEFAULT_PROFILE, storeDomain, rpc, interpret } from './client.mjs';
const options=process.argv.slice(2);
if(!options.length) { console.log('Usage: node spike/agent-qa/run.mjs stores.json output-directory');process.exit(1); }
const stores=JSON.parse(await readFile(options[0],'utf8')).map(storeDomain);
if(stores.length>10 || new Set(stores).size!==stores.length) throw new Error('Use at most ten unique stores per run.');
const output=resolve(options[1]??'outputs/agent-qa-2026-11-04');await mkdir(output,{recursive:true});
const run={startedAt:new Date().toISOString(),profile:DEFAULT_PROFILE,scope:'Read-only public policy tool experiment. No admin truth, checkout, cart, order, payment or accuracy score.',questions:QUESTIONS,stores:[]};
const wait=()=>new Promise(r=>setTimeout(r,1100));
for(const domain of stores) {
 const discovery=await rpc(domain,'tools/list');
 const tools=discovery.response?.result?.tools;
 const available=discovery.transport==='ok' && Array.isArray(tools) && tools.some(t=>t.name==='ask_business');
 const store={domain,discovery,available,results:[]};
 for(const q of QUESTIONS) {
  let result;
  if(!available) result={questionId:q.id,question:q.query,status:'not_run_tool_unavailable',answer:null};
  else {
   await wait();const call=await rpc(domain,'tools/call',q);const interpreted=interpret(call);
   result={questionId:q.id,question:q.query,...interpreted,call};
   if(call.httpStatus===429) store.rateLimited=true;
  }
  store.results.push({...result,review:{verdict:'unverified',expected:null,evidence:[],notes:'No authorized Admin API truth snapshot. Do not infer incorrect settings from an empty or unavailable answer.'}});
  if(store.rateLimited) {for(const remaining of QUESTIONS.slice(store.results.length)) store.results.push({questionId:remaining.id,question:remaining.query,status:'not_run_rate_limit',answer:null,review:{verdict:'unverified',expected:null,evidence:[]}});break;}
 }
 run.stores.push(store);await writeFile(`${output}/results.json`,JSON.stringify(run,null,2));
 console.log(`${domain}: ${store.results.map(r=>r.status).join(', ')}`);
}
run.finishedAt=new Date().toISOString();
run.summary={stores:run.stores.length,questionSlots:run.stores.reduce((n,s)=>n+s.results.length,0),questionsSent:run.stores.flatMap(s=>s.results).filter(r=>r.call).length,statusCounts:{}};
for(const r of run.stores.flatMap(s=>s.results))run.summary.statusCounts[r.status]=(run.summary.statusCounts[r.status]??0)+1;
await writeFile(`${output}/results.json`,JSON.stringify(run,null,2));
console.log(JSON.stringify(run.summary,null,2));
