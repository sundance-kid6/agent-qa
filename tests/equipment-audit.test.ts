import { test } from "node:test";
import assert from "node:assert/strict";
import fixture from "../app/fixtures/equipment-option2.proposed.json";
import {
  compareCriterion,
  auditEquipmentDataset,
} from "../app/services/products/equipment-audit";
test("import retains ten distinct SKUs and twenty distinct queries as proposed data", () => {
  assert.equal(fixture.products.length, 10);
  assert.equal(fixture.questions.length, 20);
  assert.equal(fixture.status, "proposed_not_golden");
  assert.equal(new Set(fixture.products.map((p) => p.sku)).size, 10);
  assert.equal(new Set(fixture.questions.map((p) => p.qid)).size, 20);
  for (const p of fixture.products)
    assert.doesNotMatch(
      p.sourceText,
      /Search for|baseline_failure_type|expected_sku_ids|specs\./,
    );
});
test("strict bounds do not silently become inclusive and missing facts remain unknown", () => {
  assert.equal(compareCriterion(36.5, 36), "mismatch");
  assert.equal(compareCriterion(7, { $lt: 7 }), "mismatch");
  assert.equal(compareCriterion(7, { $lte: 7 }), "match");
  assert.equal(compareCriterion(undefined, 1), "unknown");
});
test("audit identifies fixture contradictions without calling them model failures", () => {
  const report = auditEquipmentDataset(fixture.products, fixture.questions);
  assert.equal(report.accuracy, null);
  assert.ok(
    report.issues.some(
      (i) =>
        i.questionId === "Q08" &&
        i.field === "specs.width_in" &&
        i.kind === "expected_match_contradicts_criterion",
    ),
  );
  assert.ok(
    report.issues.some(
      (i) => i.questionId === "Q04" && i.kind === "voltage_requirement_widened",
    ),
  );
  assert.ok(
    report.issues.some(
      (i) => i.questionId === "Q03" && i.kind === "missing_expected_fact",
    ),
  );
});
test("generic audit also detects contradictions on unseen products and questions", () => {
  const report = auditEquipmentDataset(
    [{ sku: "new", proposedMetafields: { width: 55 } }],
    [
      {
        qid: "new-query",
        query: "under 55 wide",
        expected_sku_ids: ["new"],
        required_metafields: { width: { $lt: 55 } },
      },
    ],
  );
  assert.equal(report.issues[0].kind, "expected_match_contradicts_criterion");
});
