import{mkdir,writeFile}from'node:fs/promises';
import{compareReturns}from'../app/services/returns-compare';
import type{ReturnsTruth}from'../app/services/returns-truth.server';
const truth:ReturnsTruth={capturedAt:new Date().toISOString(),source:'synthetic_fixture',shop:'synthetic.myshopify.com',policy:{status:'available',body:'You can return products within 30 days of delivery.',url:null},rules:{status:'available',hasNextPage:false,profiles:[{id:'synthetic',default:true,updatedAt:null,returnRules:{canAcceptReturns:true,returnWindowDays:14,returnWindowStartingFrom:'ITEM_DELIVERY_DATE',extendWindowToBusinessDay:false}}]},issues:[]};
const answer='You can return products within 30 days of delivery.';
const comparison=compareReturns(truth,answer);
const out='outputs/agent-qa-truth-2026-11-04';await mkdir(out,{recursive:true});await writeFile(`${out}/synthetic-mismatch-proof.json`,JSON.stringify({label:'SYNTHETIC SOFTWARE PROOF. Not a live sandbox result.',truth,answer,comparison},null,2));
console.log(JSON.stringify(comparison,null,2));
