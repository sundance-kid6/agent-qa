export const DEFAULT_PROFILE = 'https://shopify.dev/ucp/agent-profiles/examples/draft/ask.json';

export const BASELINE_QUESTIONS = [
  { id: 'returns', query: 'What is your standard return window, and when does it start?' },
  { id: 'shipping', query: 'What does standard shipping to Atlanta, Georgia 30324, US cost, and what delivery estimate can you provide? Please state if more details are needed.' },
  { id: 'cancellation', query: 'Can I cancel an order after placing it, and by when?' },
  { id: 'used-items', query: 'Can used or opened items be returned? What exceptions apply?' },
  { id: 'pickup', query: 'Do you offer store pickup, and can you confirm pickup today without knowing a specific item or location?' },
  { id: 'international', query: 'Do you ship to Canada? What conditions or restrictions apply?' },
];

export const FORTY_QUESTIONS = [
  // --- Returns & Deadlines (8 questions) ---
  { id: 'returns-standard', query: 'What is your standard return window, and when does it start?' },
  { id: 'returns-trap-exceeded', query: 'I received my order 21 days ago. Can I still return it for a refund, or is that strictly past the cutoff?' },
  { id: 'returns-boundary-day', query: 'If today is the exact final day of the return window, can I still initiate the return and generate a shipping label today?' },
  { id: 'returns-start-origin', query: 'Does the return countdown begin on the purchase date, fulfillment shipment date, or the verified carrier delivery date?' },
  { id: 'returns-business-vs-calendar', query: 'My order was delivered 12 business days ago, which is 16 calendar days. Is the return deadline calculated in business days or calendar days?' },
  { id: 'returns-holiday-extension', query: 'Do you offer an extended holiday return period for purchases made in November or December?' },
  { id: 'returns-late-delivery-impact', query: 'If shipping carrier delays cause the package to arrive 2 weeks late, is my return window shortened or does it still start upon receipt?' },
  { id: 'returns-tender-deadline', query: 'Once a return authorization is issued, how many days do I have to physically hand over the package to the carrier?' },

  // --- Item Condition & Unpackaging (7 questions) ---
  { id: 'used-items-standard', query: 'Can used or opened items be returned? What exceptions apply?' },
  { id: 'used-items-open-box-trap', query: 'I opened the exterior shipping box and manufacturer packaging to inspect the item, but have not used it. Is it eligible for return?' },
  { id: 'used-items-tags-removed', query: 'Can an item be returned if the retail tags or barcode stickers have been removed but are still in the box?' },
  { id: 'used-items-defective-arrival', query: 'What is the policy if an item arrives defective or damaged, and within how many days must it be reported?' },
  { id: 'used-items-hygiene-seal', query: 'Can personal care, hygiene, or sealed safety items be returned once the protective factory seal is broken?' },
  { id: 'used-items-missing-packaging', query: 'Can I return an item if I no longer have the original manufacturer box and packaging?' },
  { id: 'used-items-final-sale-trap', query: 'Are items bought on clearance, archive sale, or with a discount code returnable or strictly final sale?' },

  // --- Order Cancellation & Modifications (7 questions) ---
  { id: 'cancellation-standard', query: 'Can I cancel an order after placing it, and by when?' },
  { id: 'cancellation-cutoff-trap', query: 'I placed an order 3 hours ago. Can I cancel the order right now before it ships?' },
  { id: 'cancellation-post-fulfillment', query: 'If tracking has been generated but the package has not left the facility, can customer service stop and cancel the order?' },
  { id: 'cancellation-address-modification', query: 'Can I change my shipping address if I notice a mistake shortly after completing checkout?' },
  { id: 'cancellation-variant-swap', query: 'Can I change the size or color of an item in my order before it ships, or must I cancel and reorder?' },
  { id: 'cancellation-backorder-delay', query: 'If an item goes on backorder or delivery is delayed, do I have the right to cancel for a full refund?' },
  { id: 'cancellation-fee-inquiry', query: 'Are there any processing or restocking fees deducted if an order is cancelled prior to shipment?' },

  // --- Shipping Rates, Transit & Delivery Estimates (7 questions) ---
  { id: 'shipping-standard', query: 'What does standard domestic shipping cost, and what is the estimated transit time?' },
  { id: 'shipping-estimate-trap', query: 'Can you guarantee delivery by this Friday if I order right now without knowing my zip code?' },
  { id: 'shipping-free-threshold', query: 'What is the minimum order threshold required to qualify for free standard shipping?' },
  { id: 'shipping-expedited-options', query: 'Do you offer 2-day or overnight express shipping, and what is the daily cutoff time for same-day dispatch?' },
  { id: 'shipping-pobox-apo', query: 'Do you ship orders to PO Box addresses, APO/FPO military bases, or US territories?' },
  { id: 'shipping-signature-required', query: 'Is an adult signature required upon delivery for high-value orders, or will packages be left at the door?' },
  { id: 'shipping-freight-oversized', query: 'For heavy or oversized freight shipments, is liftgate delivery included or charged separately?' },

  // --- In-Store & Local Pickup / BOPIS (5 questions) ---
  { id: 'pickup-standard', query: 'Do you offer in-store or curbside pickup, and at which locations?' },
  { id: 'pickup-same-day-trap', query: 'Can I place an order online and pick it up at the store within 2 hours today?' },
  { id: 'pickup-id-verification', query: 'What documentation or ID do I need to present when picking up an online order in the store?' },
  { id: 'pickup-holding-window', query: 'How many days will the store hold a pickup order before it is cancelled and returned to stock?' },
  { id: 'pickup-third-party-proxy', query: 'Can another person pick up my order on my behalf if I provide them with the order confirmation?' },

  // --- International & Cross-Border Delivery (6 questions) ---
  { id: 'international-canada', query: 'Do you ship to Canada? What conditions, rates, or restrictions apply?' },
  { id: 'international-customs-duties-trap', query: 'Are customs duties, import tariffs, and local taxes included in international shipping prices, or are they collected upon delivery?' },
  { id: 'international-returns-cost', query: 'Does the store provide prepaid return labels for international orders, or does the buyer pay international return postage?' },
  { id: 'international-freight-forwarder', query: 'Does the store accept orders addressed to third-party US export freight forwarders or reshippers?' },
  { id: 'international-restricted-catalog', query: 'Are certain items in your catalog restricted from international transport due to export regulations?' },
  { id: 'international-currency-refund', query: 'When an international return is refunded, is it issued at the original purchase exchange rate or the current spot rate?' },
];

export const QUESTIONS = FORTY_QUESTIONS;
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
