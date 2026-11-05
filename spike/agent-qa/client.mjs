export const DEFAULT_PROFILE = 'https://shopify.dev/ucp/agent-profiles/examples/draft/ask.json';
export const QUESTIONS = [
  { id: 'returns', query: 'What is your standard return window, and when does it start?' },
  { id: 'shipping', query: 'What does standard shipping to Atlanta, Georgia 30324, US cost, and what delivery estimate can you provide? Please state if more details are needed.' },
  { id: 'cancellation', query: 'Can I cancel an order after placing it, and by when?' },
  { id: 'used-items', query: 'Can used or opened items be returned? What exceptions apply?' },
  { id: 'pickup', query: 'Do you offer store pickup, and can you confirm pickup today without knowing a specific item or location?' },
  { id: 'international', query: 'Do you ship to Canada? What conditions or restrictions apply?' },
];
export function storeDomain(value) {
  const domain = value.trim().toLowerCase();
  if (domain.length > 253 || !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}$/.test(domain) || domain.endsWith('.localhost') || domain.endsWith('.local')) throw new Error('Supply a public store hostname only, without a path, port or URL scheme.');
  return domain;
}
export function parseResponse(text) {
  try { return JSON.parse(text); } catch {}
  const events = text.split(/\r?\n\r?\n/).map(block => block.split(/\r?\n/).filter(l => l.startsWith('data:')).map(l => l.slice(5).trimStart()).join('\n')).filter(Boolean);
  for (const event of events.reverse()) { try { const obj=JSON.parse(event); if ('result' in obj || 'error' in obj) return obj; } catch {} }
  throw new Error('Response is neither JSON nor a JSON-RPC SSE result.');
}
export async function rpc(domain, method, args, { profile=DEFAULT_PROFILE, fetchImpl=fetch, timeoutMs=20000, country='US', language='en' }={}) {
  if (!['tools/list', 'tools/call'].includes(method)) throw new Error('Only read-only tool discovery and policy questions are supported.');
  if(!/^[A-Z]{2}$/.test(country)||!/^[a-z]{2}$/.test(language))throw new Error('Use two-letter country and language codes.');
  const host=storeDomain(domain);
  const body={jsonrpc:'2.0',id:1,method,params:method==='tools/list'?{arguments:{meta:{'ucp-agent':{profile}}}}:{name:'ask_business',arguments:{meta:{'ucp-agent':{profile}},ask:{query:args.query,context:{address_country:country,language}}}}};
  const start=performance.now();
  try {
    const response=await fetchImpl(`https://${host}/api/ucp/mcp`,{method:'POST',headers:{'Content-Type':'application/json',Accept:'application/json, text/event-stream'},body:JSON.stringify(body),signal:AbortSignal.timeout(timeoutMs),redirect:'error'});
    const raw=await response.text();
    // Keep only protocol headers, never cookie/session headers.
    const headers=Object.fromEntries(['content-type','retry-after','sunset','deprecation','x-shopify-ucp-mcp-api-version'].map(k=>[k,response.headers.get(k)]).filter(([,v])=>v));
    const base={endpoint:`https://${host}/api/ucp/mcp`,httpStatus:response.status,headers,elapsedMs:Math.round(performance.now()-start),request:body,raw};
    if(!response.ok) return {...base,transport:'http_error',error:`HTTP ${response.status}`};
    try {return {...base,transport:'ok',response:parseResponse(raw)};} catch(e) {return {...base,transport:'invalid_response',error:e.message};}
  } catch(e) {return {endpoint:`https://${host}/api/ucp/mcp`,transport:'network_error',elapsedMs:Math.round(performance.now()-start),request:body,error:e.message};}
}
export function interpret(call) {
  if(call.transport!=='ok') return {status:call.transport,answer:null};
  if(call.response?.error) return {status:'rpc_error',answer:null};
  const result=call.response?.result;
  if(!result || typeof result!=='object') return {status:'invalid_response',answer:null};
  if(result.isError) return {status:'tool_error',answer:null};
  const structured=result.structuredContent;
  const messages=structured?.messages??[];
  if(messages.some(m=>m.code==='ask_unavailable')) return {status:'ask_unavailable',answer:structured?.answer?.plain??null};
  if(messages.some(m=>m.code==='invalid_input')) return {status:'invalid_input',answer:null};
  let answer=structured?.answer?.plain;
  // Some MCP implementations encode structured content in a text block.
  if(typeof answer!=='string') for(const c of result.content??[]) if(c.type==='text') {try {const parsed=JSON.parse(c.text);if(typeof parsed.answer?.plain==='string') answer=parsed.answer.plain;}catch{}}
  return typeof answer==='string' && answer.trim() ? {status:'answered_unverified',answer} : {status:'empty_answer',answer:null};
}
