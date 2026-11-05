import { RawShopifyProduct } from "../parsers/store-scraper.js";
import { ReadinessScoreResult } from "../../shared/scoring/readiness.js";
import { KitchenEquipment } from "../../shared/schema/kitchen.js";
import { PPESafety } from "../../shared/schema/ppe.js";

export function generateAuditHtmlReport(
  raw: RawShopifyProduct,
  enriched: KitchenEquipment | PPESafety,
  score: ReadinessScoreResult
): string {
  const badgeColors = {
    red: { bg: "#FEE2E2", text: "#991B1B", border: "#F87171" },
    yellow: { bg: "#FEF3C7", text: "#92400E", border: "#FBBF24" },
    green: { bg: "#D1FAE5", text: "#065F46", border: "#34D399" },
  };

  const currentTheme = badgeColors[score.badge.color] || badgeColors.red;

  const missingSpecsHtml = score.missing_critical_specs.length > 0
    ? score.missing_critical_specs
        .map(spec => `<span class="pill pill-danger">❌ ${spec}</span>`)
        .join(" ")
    : `<span class="pill pill-success">✔ All Core Specs Verified</span>`;

  const recommendationsHtml = score.recommendations
    .map((rec, i) => `<li><strong>Step ${i + 1}:</strong> ${rec}</li>`)
    .join("\n");

  const dateStr = new Date().toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <title>Compliance & AI Discovery Audit - ${raw.title}</title>
  <style>
    :root {
      --primary: #1E293B;
      --secondary: #0F172A;
      --accent: #2563EB;
      --border: #E2E8F0;
      --bg: #F8FAFC;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; }
    body { background-color: var(--bg); color: var(--primary); padding: 40px 20px; line-height: 1.5; }
    .container { max-width: 850px; margin: 0 auto; background: #FFFFFF; border: 1px solid var(--border); border-radius: 12px; box-shadow: 0 4px 12px rgba(0,0,0,0.05); padding: 40px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid var(--border); padding-bottom: 24px; margin-bottom: 30px; }
    .brand-title { font-size: 20px; font-weight: 800; color: #0F172A; letter-spacing: -0.5px; }
    .brand-sub { font-size: 13px; color: #64748B; text-transform: uppercase; letter-spacing: 1px; font-weight: 600; }
    .date-badge { font-size: 13px; color: #64748B; font-weight: 500; }
    
    .product-meta { background: #F1F5F9; border-radius: 8px; padding: 16px 20px; margin-bottom: 30px; }
    .product-meta h2 { font-size: 18px; color: #0F172A; margin-bottom: 6px; }
    .product-meta p { font-size: 13px; color: #475569; word-break: break-all; }
    
    .scorecard { display: flex; gap: 30px; align-items: center; background: #FFFFFF; border: 1px solid var(--border); border-radius: 10px; padding: 25px; margin-bottom: 30px; }
    .score-circle { min-width: 130px; height: 130px; border-radius: 50%; display: flex; flex-direction: column; align-items: center; justify-content: center; background: ${currentTheme.bg}; border: 4px solid ${currentTheme.border}; color: ${currentTheme.text}; }
    .score-number { font-size: 42px; font-weight: 900; line-height: 1; }
    .score-denom { font-size: 14px; font-weight: 600; opacity: 0.8; }
    .score-status { font-size: 12px; font-weight: 800; text-transform: uppercase; margin-top: 4px; }
    
    .breakdown-grid { flex: 1; }
    .breakdown-row { margin-bottom: 12px; }
    .breakdown-label { display: flex; justify-content: space-between; font-size: 13px; font-weight: 600; margin-bottom: 4px; }
    .bar-bg { width: 100%; height: 8px; background: #E2E8F0; border-radius: 4px; overflow: hidden; }
    .bar-fill { height: 100%; border-radius: 4px; }
    
    .section-title { font-size: 16px; font-weight: 700; color: #0F172A; margin-bottom: 12px; display: flex; align-items: center; gap: 8px; }
    .warning-box { background: #FFFBEB; border-left: 4px solid #F59E0B; padding: 16px; border-radius: 0 8px 8px 0; margin-bottom: 30px; font-size: 14px; color: #92400E; }
    
    .pill { display: inline-block; padding: 4px 10px; border-radius: 20px; font-size: 12px; font-weight: 700; margin: 0 4px 6px 0; }
    .pill-danger { background: #FEE2E2; color: #B91C1C; border: 1px solid #FCA5A5; }
    .pill-success { background: #D1FAE5; color: #047857; border: 1px solid #6EE7B7; }
    
    .recommendations-list { padding-left: 20px; margin-bottom: 30px; font-size: 14px; color: #334155; }
    .recommendations-list li { margin-bottom: 8px; }
    
    .footer { border-top: 1px solid var(--border); padding-top: 20px; display: flex; justify-content: space-between; align-items: center; font-size: 13px; color: #64748B; }
    .cta-btn { background: #0F172A; color: #FFFFFF; padding: 10px 20px; border-radius: 6px; text-decoration: none; font-weight: 600; font-size: 13px; }
    
    @media print {
      body { padding: 0; background: #FFF; }
      .container { box-shadow: none; border: none; padding: 0; }
      .cta-btn { display: none; }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <div>
        <div class="brand-title">Shopify B2B Compliance & AI Readiness Audit</div>
        <div class="brand-sub">Commercial Foodservice & Safety Gear Intelligence</div>
      </div>
      <div class="date-badge">${dateStr}</div>
    </div>

    <div class="product-meta">
      <h2>${raw.title}</h2>
      <p><strong>Store Domain:</strong> ${raw.store_name} &nbsp;|&nbsp; <strong>Vendor:</strong> ${raw.vendor || "N/A"}</p>
      <p><strong>Evaluated URL:</strong> <a href="${raw.url}" target="_blank" style="color: #2563EB;">${raw.url}</a></p>
    </div>

    <div class="scorecard">
      <div class="score-circle">
        <div class="score-number">${score.overall_score}</div>
        <div class="score-denom">/ 100</div>
        <div class="score-status">${score.badge.label.split(" ")[0]}</div>
      </div>
      <div class="breakdown-grid">
        <div class="breakdown-row">
          <div class="breakdown-label">
            <span>Regulatory & Health Certifications (NSF / UL / ANSI)</span>
            <span>${score.breakdown.certifications.score} / ${score.breakdown.certifications.max} pts</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" style="width: ${(score.breakdown.certifications.score / score.breakdown.certifications.max) * 100}%; background: #EF4444;"></div>
          </div>
        </div>

        <div class="breakdown-row">
          <div class="breakdown-label">
            <span>Core Utility Hookups (Voltage, Phase, BTU, Dimensions)</span>
            <span>${score.breakdown.specs.score} / ${score.breakdown.specs.max} pts</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" style="width: ${(score.breakdown.specs.score / score.breakdown.specs.max) * 100}%; background: #F59E0B;"></div>
          </div>
        </div>

        <div class="breakdown-row">
          <div class="breakdown-label">
            <span>GEO Title Structure (Brand + Category + Primary Spec)</span>
            <span>${score.breakdown.title.score} / ${score.breakdown.title.max} pts</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" style="width: ${(score.breakdown.title.score / score.breakdown.title.max) * 100}%; background: #3B82F6;"></div>
          </div>
        </div>

        <div class="breakdown-row">
          <div class="breakdown-label">
            <span>Structured Presentation & Alt Text</span>
            <span>${score.breakdown.description.score} / ${score.breakdown.description.max} pts</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" style="width: ${(score.breakdown.description.score / score.breakdown.description.max) * 100}%; background: #10B981;"></div>
          </div>
        </div>
      </div>
    </div>

    <div class="warning-box">
      <strong>⚠️ The AI Search Penalty:</strong> When contractors, chefs, or procurement officers query AI shopping engines (ChatGPT, Google Gemini, Perplexity) with hard constraints like <em>"NSF-certified commercial fryer with 100k+ BTU"</em>, your listing is <strong>disqualified from recommendations</strong> because compliance attributes are missing from your backend Shopify search filters.
    </div>

    <div class="section-title">🚨 Detected Compliance Gaps</div>
    <div style="margin-bottom: 25px;">
      ${missingSpecsHtml}
    </div>

    <div class="section-title">📋 Remediation Checklist</div>
    <ol class="recommendations-list">
      ${recommendationsHtml}
    </ol>

    <div class="footer">
      <div>
        Generated by <strong>Shopify Catalog Intelligence Engine</strong><br/>
        Audit Reference: <code>AUD-${raw.handle.toUpperCase()}-${Date.now().toString().slice(-4)}</code>
      </div>
      <div>
        <a href="mailto:outreach@shopify-ai.com?subject=Full%20Catalog%20Audit%20Request%20-%20${raw.store_name}" class="cta-btn">Request Full Catalog Audit</a>
      </div>
    </div>
  </div>
</body>
</html>`;
}
