import { createHash, randomUUID } from "node:crypto";
import { z } from "zod";
import db from "../../db.server";

type PolicyReader = {
  graphql(query: string): Promise<{ ok: boolean; json(): Promise<unknown> }>;
};

const policyResponse = z.object({
  errors: z.array(z.unknown()).optional(),
  data: z.object({
    shop: z.object({
      myshopifyDomain: z.string(),
      shopPolicies: z.array(
        z.object({
          id: z.string(),
          type: z.string(),
          body: z.string(),
          updatedAt: z.string(),
        }),
      ),
    }),
  }),
});

export async function readRefundPolicy(admin: PolicyReader, shop: string) {
  const response = await admin.graphql(
    "#graphql\nquery RefundPolicyDraftSource { shop { myshopifyDomain shopPolicies { id type body updatedAt } } }",
  );
  const body = policyResponse.safeParse(await response.json());
  if (
    !response.ok ||
    !body.success ||
    body.data.errors?.length ||
    body.data.data.shop.myshopifyDomain !== shop
  ) {
    throw new Error("Current refund policy could not be verified.");
  }
  const policies = body.data.data.shop.shopPolicies.filter(
    (policy) => policy.type === "REFUND_POLICY",
  );
  if (policies.length > 1)
    throw new Error("Current refund policy could not be verified.");
  const policy = policies[0] ?? null;
  return {
    body: policy?.body ?? "",
    hash: createHash("sha256").update(JSON.stringify(policy)).digest("hex"),
  };
}

export async function saveRefundPolicyDecision(
  shop: string,
  revision: string,
  source: Awaited<ReturnType<typeof readRefundPolicy>>,
  decision: { intent: "save"; proposedText: string } | { intent: "approve" },
) {
  await db.$transaction(async (tx) => {
    // Lock the same installation row as uninstall before touching its draft.
    const installation = await tx.qASettings.updateMany({
      where: { shop, installed: true },
      data: { installed: true },
    });
    if (!installation.count)
      throw new Error(
        "Open the AgentProof dashboard to verify installation first.",
      );

    const draft = await tx.refundPolicyDraft.findUnique({ where: { shop } });
    if ((draft?.revision ?? "") !== revision)
      throw new Error(
        "This draft changed. Review the latest version and try again.",
      );

    const nextRevision = randomUUID();
    if (decision.intent === "approve") {
      if (!draft || draft.sourceHash !== source.hash)
        throw new Error(
          "The Shopify policy changed. Review the current policy and save a new draft first.",
        );
      await tx.refundPolicyDraft.update({
        where: { shop },
        data: {
          revision: nextRevision,
          approvedAt: new Date(),
          originalBody: source.body,
        },
      });
      return;
    }

    const data = {
      revision: nextRevision,
      sourceHash: source.hash,
      proposedText: decision.proposedText,
      approvedAt: null,
      originalBody: null,
    };
    await tx.refundPolicyDraft.upsert({
      where: { shop },
      create: { shop, ...data },
      update: data,
    });
  });
}
