import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { analyzeCatalog, readSource } from '../app/services/intake-prototype.server';
const catalog = 'Handle,Title,Variant SKU\nfridge,Fridge,SHOP-A\nfridge,,SHOP-B\n';
const mapping = 'Variant SKU,Model,Source File\nSHOP-A,M-1,spec.txt\nSHOP-B,M-10,spec.txt\n';
const source = (text: string) => [{file:'spec.txt',page:null,text}];
test('binds specs to exact manufacturer models, preserves variant title', () => {
 const result = analyzeCatalog(catalog,mapping,source('M-1: 115V, 1-Phase\nM-10: 208V, 3-Phase'));
 assert.equal(result[0].value,'115V'); assert.equal(result[3].value,'208V'); assert.equal(result[3].title,'Fridge');
 assert.equal(result[0].sku,'SHOP-A');
});
test('does not borrow another model’s voltage',()=>assert.equal(analyzeCatalog(catalog,mapping,source('M-10: 208V'))[0].status,'missing'));
test('conflicting values remain unresolved',()=>assert.equal(analyzeCatalog(catalog,mapping,source('M-1: 115V\nM-1: 208V'))[0].status,'conflict'));
test('voltage ranges require review',()=>assert.equal(analyzeCatalog(catalog,mapping,source('M-1: 115/208V'))[0].status,'conflict'));
test('duplicate store SKUs cannot be approved',()=>assert.equal(analyzeCatalog(catalog+'other,Other,SHOP-A\n',mapping,source('M-1: 115V'))[0].status,'unmapped'));
test('missing model mapping is explicit',()=>assert.equal(analyzeCatalog(catalog,'Variant SKU,Model,Source File\n',[])[0].status,'unmapped'));
test('duplicate mapping cannot choose arbitrarily',()=>assert.equal(analyzeCatalog(catalog,mapping+'SHOP-A,M-2,spec.txt\n',source('M-1: 115V'))[0].status,'unmapped'));
test('missing source file is explicit',()=>assert.equal(analyzeCatalog(catalog,mapping,[])[0].status,'unmapped'));
test('missing required CSV headers reject the batch',()=>assert.throws(()=>analyzeCatalog('Name\nA',mapping,[]),/Missing CSV header/));
test('malformed CSV rejects the batch',()=>assert.throws(()=>analyzeCatalog('Handle,Title,Variant SKU\na,b,c,d',mapping,[]),/Invalid CSV/));
test('image-only continuation rows do not create phantom variants',()=>assert.equal(analyzeCatalog(catalog+'fridge,,\n',mapping,[]).length,6));
test('HTML sources discard script content and preserve lines',async()=>{
 const pages=await readSource('spec.html',new TextEncoder().encode('<script>M-1: 999V</script><p>M-1: 115V</p><p>M-10: 208V</p>'));
 assert.equal(pages[0].text.includes('999'),false); const result=analyzeCatalog(catalog,mapping.replaceAll('spec.txt','spec.html'),pages); assert.equal(result[0].value,'115V');
});
test('PDF sources preserve page evidence and exact model scope',async()=>{
 const p=await readSource('specifications.pdf',new Uint8Array(await readFile('examples/catalog-prototype/specifications.pdf')));
 const c=await readFile('examples/catalog-prototype/catalog.csv','utf8'),m=await readFile('examples/catalog-prototype/source-map.csv','utf8');
 const r=analyzeCatalog(c,m,p); assert.equal(r[0].value,'115V'); assert.equal(r[3].value,'208V'); assert.equal(r[0].evidence[0].page,1); assert.equal(r[9].status,'missing');
});
test('unsupported source formats reject cleanly',async()=>assert.rejects(()=>readSource('spec.exe',new Uint8Array()),/Use PDF/));
test('BTU extraction normalizes punctuation without guessing',()=>assert.equal(analyzeCatalog(catalog,mapping,source('M-1: 30,000 BTU/hr'))[2].value,'30000'));
test('negated and optional specifications are not supported facts',()=>{
 assert.equal(analyzeCatalog(catalog,mapping,source('M-1: not 208V'))[0].status,'conflict');
 assert.equal(analyzeCatalog(catalog,mapping,source('M-1: optional 208V'))[0].status,'conflict');
});
test('electrical tuples require an explicit source units header',()=>{
 assert.equal(analyzeCatalog(catalog,mapping,source('M-1: 115/60/1'))[0].status,'missing');
 const result=analyzeCatalog(catalog,mapping,source('Voltage (V/Hz/Ph)\nM-1: 115/60/1\nM-10: 208-230/115/60/1'));
 assert.equal(result[0].value,'115V');assert.equal(result[1].value,'1-Phase');assert.equal(result[3].status,'conflict');
});
test('mixed model rows remain unresolved even if a value occurs once',()=>assert.equal(analyzeCatalog(catalog,mapping,source('M-1 and M-10: 115V'))[0].status,'conflict'));
test('single-model electrical section supports labelled voltage, retaining heading evidence',()=>{
 const result=analyzeCatalog(catalog,mapping,source('Model : M-1\nELECTRICAL DATA\nVoltage 115/60/1\nDIMENSIONAL DATA\nHeight 80'));
 assert.equal(result[0].value,'115V'); assert.match(result[0].evidence[0].quote,/Model : M-1\nELECTRICAL DATA\nVoltage/);
 assert.equal(result[1].status,'missing'); // Phase tuple units are not stated.
 assert.equal(result[3].status,'missing');
});
test('section inheritance rejects multiple model headings and facts outside the electrical section',()=>{
 for(const text of ['Model : M-1\nModel : M-10\nELECTRICAL DATA\nVoltage 115/60/1', 'Model : M-1\nELECTRICAL DATA\nAmps 2\nDIMENSIONAL DATA\nVoltage 115/60/1']) {
  assert.equal(analyzeCatalog(catalog,mapping,source(text))[0].status,'missing');
 }
});
test('section ranges and uncertain alternatives cannot be approved',()=>{
 for(const text of ['Voltage 208-230/60/1','Voltage 115/60/1 optional']) {
 assert.equal(analyzeCatalog(catalog,mapping,source(`Model : M-1\nELECTRICAL DATA\n${text}`))[0].status,'conflict');
 }
});
