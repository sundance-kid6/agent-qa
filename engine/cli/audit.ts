#!/usr/bin/env node
import { Command } from "commander";
import path from "node:path";
import fs from "node:fs";
import { fetchPublicShopifyProduct, parseShopifyProductUrl } from "../parsers/store-scraper.js";
import { extractProductSpecs } from "../ai/extractor.js";
import { calculateReadinessScore } from "../../shared/scoring/readiness.js";
import { generateAuditHtmlReport } from "./report-template.js";

const program = new Command();

program
  .name("audit")
  .description("B2B Compliance & AI Discovery Micro-Audit CLI for Shopify product listings")
  .version("0.1.0")
  .argument("<url>", "Public Shopify product URL (e.g. https://store.com/products/atosa-atfs-40-ng-fryer)")
  .option("-o, --out <directory>", "Output directory for the generated HTML audit report", "./audits")
  .option("-j, --json", "Output extracted standardized JSON to stdout", false)
  .addHelpText(
    "after",
    `
Examples:
  $ npm run audit -- https://thepremierrestaurantwarehouse.com/products/atosa-atfs-40-ng-fryer
  $ npm run audit -- https://unclewiener.com/products/commercial-dishwasher-dxeg400
  $ npm run audit -- https://industrialsafetygear.com/products/cut-resistant-gloves-a4 --out ./reports
`
  )
  .action(async (inputUrl: string, options: { out: string; json: boolean }) => {
    const startTime = Date.now();

    // 1. URL validation
    let validUrl: URL;
    try {
      validUrl = new URL(inputUrl);
      if (!/^https?:$/.test(validUrl.protocol)) {
        throw new Error("URL must begin with http:// or https://");
      }
    } catch (e: any) {
      console.error(`\n❌ [Invalid URL Error]: "${inputUrl}" is not a valid HTTP/HTTPS URL.`);
      console.error(`   Example: npm run audit -- https://thepremierrestaurantwarehouse.com/products/atosa-atfs-40-ng-fryer\n`);
      process.exit(1);
    }

    console.log("\n============================================================");
    console.log("  SHOPIFY B2B COMPLIANCE & AI DISCOVERY MICRO-AUDIT");
    console.log("  Target: Commercial Foodservice & Safety Equipment");
    console.log("============================================================\n");

    const { storeName, handle } = parseShopifyProductUrl(inputUrl);
    console.log(`🌐 Target Store:  ${storeName}`);
    console.log(`🏷️  Product Handle: ${handle}`);
    console.log(`🔗 Target URL:     ${inputUrl}\n`);

    // 2. Fetch public product listing
    console.log("📡 [Step 1/4] Fetching public Shopify product data...");
    const rawProduct = await fetchPublicShopifyProduct(inputUrl);
    console.log(`   ✓ Retrieved: "${rawProduct.title}"`);
    console.log(`   ✓ Vendor:    ${rawProduct.vendor || "Not specified"}`);
    console.log(`   ✓ Variants:  ${rawProduct.variants?.length || 0} variant(s) detected\n`);

    // 3. Extract compliance specs into strict schema
    console.log("🤖 [Step 2/4] Parsing and standardizing compliance specs...");
    const extraction = await extractProductSpecs(rawProduct);
    const providerLabel =
      extraction.provider === "GEMINI_2_FLASH"
        ? "Google Gemini 2.0 Flash (Multimodal/JSON)"
        : "Deterministic Heuristic Compliance Engine";
    console.log(`   ✓ Engine:    ${providerLabel}`);
    if (extraction.tokenCostEstimateDollars > 0) {
      console.log(`   ✓ Cost Est:  ~$${extraction.tokenCostEstimateDollars.toFixed(4)} USD`);
    }
    console.log(`   ✓ Standardized Vertical: ${extraction.product.vertical}\n`);

    // 4. Calculate 0–100 Readiness Score
    console.log("📊 [Step 3/4] Calculating 0–100 B2B AI Readiness Score...");
    const score = calculateReadinessScore(extraction.product);

    const badgeIcon =
      score.badge.tone === "critical" ? "🔴" : score.badge.tone === "warning" ? "🟡" : "🟢";

    console.log(`\n------------------------------------------------------------`);
    console.log(`  SCORECARD:  ${badgeIcon}  ${score.overall_score} / 100  [${score.badge.label.toUpperCase()}]`);
    console.log(`------------------------------------------------------------`);
    console.log(
      `  • Regulatory Certifications (NSF/UL/ANSI): ${score.breakdown.certifications.score.toString().padStart(2)} / ${score.breakdown.certifications.max} pts`
    );
    console.log(
      `  • Core Utility Hookups (V/Phase/BTU/Dims):   ${score.breakdown.specs.score.toString().padStart(2)} / ${score.breakdown.specs.max} pts`
    );
    console.log(
      `  • GEO Title Optimization:                 ${score.breakdown.title.score.toString().padStart(2)} / ${score.breakdown.title.max} pts`
    );
    console.log(
      `  • Structured Description & Alt Text:       ${score.breakdown.description.score.toString().padStart(2)} / ${score.breakdown.description.max} pts`
    );
    console.log(`------------------------------------------------------------\n`);

    // Critical gaps
    if (score.missing_critical_specs.length > 0) {
      console.log(`🚨 Critical Compliance Gaps Detected:`);
      for (const gap of score.missing_critical_specs) {
        console.log(`   ❌ ${gap}`);
      }
      console.log("");
    } else {
      console.log(`✅ All core commercial specifications verified!\n`);
    }

    // Recommendations
    console.log(`📋 Remediation Recommendations:`);
    score.recommendations.forEach((rec, idx) => {
      console.log(`   ${idx + 1}. ${rec}`);
    });
    console.log("");

    // 5. Generate and write 1-page HTML report
    console.log("📄 [Step 4/4] Generating standalone HTML audit report...");
    const reportHtml = generateAuditHtmlReport(rawProduct, extraction.product, score);

    const outDir = path.resolve(process.cwd(), options.out);
    if (!fs.existsSync(outDir)) {
      fs.mkdirSync(outDir, { recursive: true });
    }

    const filename = `audit-${rawProduct.handle || "product"}.html`;
    const outputPath = path.join(outDir, filename);
    fs.writeFileSync(outputPath, reportHtml, "utf-8");

    const elapsedMs = Date.now() - startTime;
    const fileUrl = `file:///${outputPath.replace(/\\/g, "/")}`;

    console.log(`   ✓ Report saved to: ${outputPath}`);
    console.log(`   ✓ Click to view:   ${fileUrl}\n`);
    console.log(`🎉 Micro-Audit completed successfully in ${(elapsedMs / 1000).toFixed(2)}s`);
    console.log(`💼 Hand this HTML report to PM Finn for merchant outreach.\n`);

    if (options.json) {
      console.log("--- Extracted Standardized Schema JSON ---");
      console.log(JSON.stringify(extraction.product, null, 2));
      console.log("-----------------------------------------");
    }
  });

program.parseAsync(process.argv).catch((error) => {
  console.error("\n❌ Audit CLI execution error:", error.message || error);
  process.exit(1);
});
