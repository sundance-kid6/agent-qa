import test from "node:test";
import assert from "node:assert/strict";
import { approvedBetaShop } from "../app/services/beta-access";
test("beta approval preserves a single-store setting and explicitly approves multiple shops",()=>{
 assert.equal(approvedBetaShop("one.myshopify.com","one.myshopify.com"),true);
 assert.equal(approvedBetaShop("two.myshopify.com","one.myshopify.com, two.myshopify.com"),true);
 assert.equal(approvedBetaShop("other.myshopify.com","one.myshopify.com,two.myshopify.com"),false);
});
test("beta approval fails closed for empty, wildcard, URL, malformed and over-limit configuration",()=>{
 for(const value of [undefined,"","*","*.myshopify.com","https://one.myshopify.com","one.myshopify.com,","one.myshopify.com, bad",Array.from({length:11},(_,i)=>`store-${i}.myshopify.com`).join(",")]) assert.equal(approvedBetaShop("one.myshopify.com",value),false);
 assert.equal(approvedBetaShop("one.myshopify.com.evil.test","one.myshopify.com"),false);
 assert.equal(approvedBetaShop("store-9.myshopify.com",Array.from({length:10},(_,i)=>`store-${i}.myshopify.com`).join(",")),true);
});
