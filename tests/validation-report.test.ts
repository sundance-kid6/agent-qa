import { test } from 'node:test';
import assert from 'node:assert/strict';
import { analyzeCatalog } from '../app/services/intake-prototype.server';
import { validationRows } from '../app/services/validation-report';
const findings=analyzeCatalog('Handle,Title,Variant SKU\nf,Fridge,A\nf,,B','Variant SKU,Model,Source File\nA,M1,s.txt\nB,M2,s.txt',[{file:'s.txt',page:2,text:'M1: 115V\nM2: 208V'}]);
test('report groups variants and never treats source support as verified human accuracy',()=>{
 const rows=validationRows(findings,{}); assert.equal(rows.length,2); assert.equal(rows[0]['Human accuracy check'],'not checked'); assert.equal(rows[0]['Competitor comparison'],'Not tested'); assert.equal(rows[0]['Supported fields'],1); assert.equal(rows[0]['Missing fields'],2); assert.match(rows[0].Evidence,/page 2/);
});
test('review records accuracy, identity, effort and notes without altering extraction',()=>{
 const rows=validationRows(findings,{'0':{correctness:'needs correction',variantMatch:'incorrect',minutes:'2.5',notes:'Wrong source'}});
 assert.equal(rows[0]['Review minutes'],2.5);assert.equal(rows[0]['Human accuracy check'],'needs correction');assert.equal(findings[0].value,'115V');
});
test('negative or invalid review duration is left unreported',()=>{
 for(const minutes of ['-1','NaN','']) assert.equal(validationRows(findings,{'0':{correctness:'not checked',variantMatch:'not checked',minutes,notes:''}})[0]['Review minutes'],'');
});
