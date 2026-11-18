import { test, after } from "node:test";
import assert from "node:assert/strict";
import { profileURL } from "../app/services/qa/client.server";
const saved = { profile: process.env.QA_AGENT_PROFILE_URL, app: process.env.SHOPIFY_APP_URL, mode: process.env.NODE_ENV };
after(() => {
  for (const [key, value] of Object.entries({ QA_AGENT_PROFILE_URL: saved.profile, SHOPIFY_APP_URL: saved.app, NODE_ENV: saved.mode })) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  }
});
test("production derives its shipped profile from the configured HTTPS app origin", () => {
  process.env.NODE_ENV = "production";
  delete process.env.QA_AGENT_PROFILE_URL;
  process.env.SHOPIFY_APP_URL = "https://neuroheart-agent-qa.onrender.com/";
  assert.equal(profileURL(), "https://neuroheart-agent-qa.onrender.com/ucp/ask-profile.json");
});
test("an explicit profile remains authoritative", () => {
  process.env.QA_AGENT_PROFILE_URL = "https://profiles.example.com/ask.json";
  assert.equal(profileURL(), "https://profiles.example.com/ask.json");
});
test("production never derives a public profile from HTTP or credential-bearing addresses", () => {
  delete process.env.QA_AGENT_PROFILE_URL;
  process.env.NODE_ENV = "production";
  for (const app of ["http://localhost:3000", "https://user:secret@example.com", "not-a-url", ""]) {
    process.env.SHOPIFY_APP_URL = app;
    assert.throws(() => profileURL(), /profile|app URL/i);
  }
});
