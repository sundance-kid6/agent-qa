import test from "node:test";
import assert from "node:assert/strict";
import { approvedBetaShop, shopAllowedForAi } from "../app/services/beta-access";
import { qaAiEnabled } from "../app/services/qa/ai-grader.server";
import { documentAiEnabled } from "../app/services/documents/provider.server";
import { catalogAiEnabled } from "../app/services/catalog-review/ai-drafts.server";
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

test("shopAllowedForAi allows any valid myshopify.com domain when QA_AI_ALLOW_ALL_SHOPS=1", () => {
 assert.equal(shopAllowedForAi("shopify-reviewer-123.myshopify.com", undefined, "1"), true);
 assert.equal(shopAllowedForAi("shopify-reviewer-123.myshopify.com", "other.myshopify.com", "1"), true);
 assert.equal(shopAllowedForAi("shopify-reviewer-123.myshopify.com", "other.myshopify.com", "0"), false);
 assert.equal(shopAllowedForAi("shopify-reviewer-123.myshopify.com", "other.myshopify.com", undefined), false);
 for (const invalid of ["", "evil.test", "one.myshopify.com.evil.test", "https://one.myshopify.com", "*"]) {
  assert.equal(shopAllowedForAi(invalid, undefined, "1"), false);
 }
});

test("QA, document, and catalog AI gates work for reviewer stores when QA_AI_ALLOW_ALL_SHOPS=1", () => {
 const keys = [
  "QA_AI_ALLOW_ALL_SHOPS",
  "QA_AI_ENABLED",
  "QA_AI_SHOP",
  "QA_AI_PROVIDER",
  "QA_DOCUMENT_AI_SHOP",
  "CATALOG_AI_SHOP",
  "CATALOG_AI_PROVIDER",
  "GEMINI_API_KEY",
  "OPENAI_API_KEY",
 ];
 const saved = Object.fromEntries(keys.map((k) => [k, process.env[k]]));
 const reviewerShop = "shopify-reviewer-store.myshopify.com";
 try {
  process.env.QA_AI_ALLOW_ALL_SHOPS = "1";
  process.env.QA_AI_ENABLED = "1";
  delete process.env.QA_AI_SHOP;
  delete process.env.QA_AI_PROVIDER;
  delete process.env.QA_DOCUMENT_AI_SHOP;
  delete process.env.CATALOG_AI_SHOP;
  delete process.env.CATALOG_AI_PROVIDER;
  process.env.GEMINI_API_KEY = "test-gemini";
  process.env.OPENAI_API_KEY = "test-openai";

  assert.equal(qaAiEnabled(reviewerShop), true);
  assert.equal(documentAiEnabled(reviewerShop), true);
  assert.equal(catalogAiEnabled(reviewerShop), true);

  // Invalid domain or missing credentials still fail closed.
  assert.equal(qaAiEnabled("reviewer.evil.test"), false);
  assert.equal(documentAiEnabled("reviewer.evil.test"), false);
  assert.equal(catalogAiEnabled("reviewer.evil.test"), false);

  process.env.QA_AI_ENABLED = "0";
  assert.equal(qaAiEnabled(reviewerShop), false);
  delete process.env.OPENAI_API_KEY;
  assert.equal(documentAiEnabled(reviewerShop), false);
  delete process.env.GEMINI_API_KEY;
  assert.equal(catalogAiEnabled(reviewerShop), false);
 } finally {
  for (const key of keys) {
   if (saved[key] === undefined) delete process.env[key];
   else process.env[key] = saved[key];
  }
 }
});
