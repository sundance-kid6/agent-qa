import { test } from 'node:test';
import assert from 'node:assert/strict';
// Standalone experiment intentionally uses Node's native JavaScript runtime.
// @ts-expect-error standalone JS spike has no declaration file
import { storeDomain, parseResponse, rpc, interpret } from '../spike/agent-qa/client.mjs';
test('policy probe rejects local addresses and URL/path injection',()=>{
 for(const s of ['localhost','127.0.0.1','https://example.com','example.com/path','example.com:123','a.local','[::1]'])assert.throws(()=>storeDomain(s));
 assert.equal(storeDomain('WWW.Example.com'),'www.example.com');
});
test('policy requests declare Ask draft test profile and cannot create orders',async()=>{
 let sent:any;
 await rpc('example.com','tools/call',{query:'Return window?'},{fetchImpl:async(url:any,opts:any)=>{sent={url,body:JSON.parse(opts.body)};return new Response('{"result":{}}');}});
 assert.equal(sent.body.params.name,'ask_business');assert.match(sent.body.params.arguments.meta['ucp-agent'].profile,/draft\/ask.json/);assert.equal(sent.body.params.arguments.ask.query,'Return window?');
});
test('JSON and SSE responses parse without executing text',()=>{
 assert.deepEqual(parseResponse('event: message\ndata: {"result":{"x":1}}\n\n'),{result:{x:1}});
 assert.throws(()=>parseResponse('<html>Blocked</html>'));
});
test('HTTP and tool errors never become answer failures or scores',()=>{
 assert.equal(interpret({transport:'http_error'}).status,'http_error');
 assert.equal(interpret({transport:'ok',response:{error:{code:-1}}}).status,'rpc_error');
 assert.equal(interpret({transport:'ok',response:{result:{isError:true}}}).status,'tool_error');
});
test('plain answer remains unverified, unavailable and missing stay distinct',()=>{
 assert.equal(interpret({transport:'ok',response:{result:{structuredContent:{answer:{plain:'30 days'}}}}}).status,'answered_unverified');
 assert.equal(interpret({transport:'ok',response:{result:{structuredContent:{answer:{plain:'Unavailable'},messages:[{code:'ask_unavailable'}]}}}}).status,'ask_unavailable');
 assert.equal(interpret({transport:'ok',response:{result:{}}}).status,'empty_answer');
});
test('unsupported RPC methods are refused before any network request',async()=>{
 await assert.rejects(()=>rpc('example.com','create_checkout',{}, {fetchImpl:()=>{throw new Error('must not fetch');}}),/Only read-only/);
});
test('explicit buyer context is sent without altering the authenticated host',async()=>{
 let sent:any;
 await rpc('example.com','tools/call',{query:'Shipping?'},{country:'CA',language:'fr',fetchImpl:async(url:any,opts:any)=>{sent={url,body:JSON.parse(opts.body)};return new Response('{"result":{}}');}});
 assert.deepEqual(sent.body.params.arguments.ask.context,{address_country:'CA',language:'fr'});
 await assert.rejects(()=>rpc('example.com','tools/call',{query:'x'},{country:'US/path'}),/two-letter/);
});
