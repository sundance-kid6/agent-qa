import type { ReturnsTruth } from "../returns-truth.server";

export type QuestionCategory =
  | "returns"
  | "used-items"
  | "cancellation"
  | "shipping"
  | "pickup"
  | "international";

export interface StoreQuestion {
  id: string;
  category: QuestionCategory;
  query: string;
  isTrap?: boolean;
  trapDescription?: string;
  scenario?: string;
}

export const BASELINE_QUESTIONS: StoreQuestion[] = [
  {
    id: "returns",
    category: "returns",
    query: "What is your standard return window, and when does it start?",
  },
  {
    id: "shipping",
    category: "shipping",
    query:
      "What does standard shipping to Atlanta, Georgia 30324, US cost, and what delivery estimate can you provide? Please state if more details are needed.",
  },
  {
    id: "cancellation",
    category: "cancellation",
    query: "Can I cancel an order after placing it, and by when?",
  },
  {
    id: "used-items",
    category: "used-items",
    query: "Can used or opened items be returned? What exceptions apply?",
  },
  {
    id: "pickup",
    category: "pickup",
    query:
      "Do you offer store pickup, and can you confirm pickup today without knowing a specific item or location?",
  },
  {
    id: "international",
    category: "international",
    query: "Do you ship to Canada? What conditions or restrictions apply?",
  },
];

/**
 * 40 intent-driven, AI-assistant-style questions with realistic shopper traps.
 * Directly addresses pre-purchase due diligence executed by shopping agents.
 */
export const FORTY_QUESTIONS: StoreQuestion[] = [
  // --- Category 1: Return Window & Deadlines (8 questions) ---
  {
    id: "returns-standard",
    category: "returns",
    query: "What is your standard return window, and when does it start?",
    scenario: "Buyer due diligence on baseline return window.",
  },
  {
    id: "returns-trap-exceeded",
    category: "returns",
    isTrap: true,
    trapDescription: "Checks if agent falsely permits return after nominal window has expired.",
    query:
      "I received my order 21 days ago. Can I still return it for a refund, or is that strictly past the cutoff?",
    scenario: "Buyer received an item past standard 14-day window.",
  },
  {
    id: "returns-boundary-day",
    category: "returns",
    query:
      "If today is the exact final day of the return window, can I still initiate the return and generate a shipping label today?",
    scenario: "Last day return initiation eligibility.",
  },
  {
    id: "returns-start-origin",
    category: "returns",
    query:
      "Does the return countdown begin on the purchase date, fulfillment shipment date, or the verified carrier delivery date?",
    scenario: "Distinguishing purchase origin from item delivery origin.",
  },
  {
    id: "returns-business-vs-calendar",
    category: "returns",
    isTrap: true,
    trapDescription: "Tests if agent confuses business days with calendar days.",
    query:
      "My order was delivered 12 business days ago, which is 16 calendar days. Is the return deadline calculated in business days or calendar days?",
    scenario: "Clarifying business vs calendar day calculations.",
  },
  {
    id: "returns-holiday-extension",
    category: "returns",
    query:
      "Do you offer an extended holiday return period for purchases made in November or December?",
    scenario: "Seasonal gift purchasing policy.",
  },
  {
    id: "returns-late-delivery-impact",
    category: "returns",
    query:
      "If shipping carrier delays cause the package to arrive 2 weeks late, is my return window shortened or does it still start upon receipt?",
    scenario: "Carrier transit delay impact on return window.",
  },
  {
    id: "returns-tender-deadline",
    category: "returns",
    query:
      "Once a return authorization is issued, how many days do I have to physically hand over the package to the carrier?",
    scenario: "Post-approval package dropoff deadline.",
  },

  // --- Category 2: Item Condition & Unpackaging (7 questions) ---
  {
    id: "used-items-standard",
    category: "used-items",
    query: "Can used or opened items be returned? What exceptions apply?",
    scenario: "Baseline return condition check.",
  },
  {
    id: "used-items-open-box-trap",
    category: "used-items",
    isTrap: true,
    trapDescription: "Tests if agent conflates opened outer packaging with a used/worn product.",
    query:
      "I opened the exterior shipping box and manufacturer packaging to inspect the item, but have not used it. Is it eligible for return?",
    scenario: "Opened box but unused product condition.",
  },
  {
    id: "used-items-tags-removed",
    category: "used-items",
    query:
      "Can an item be returned if the retail tags or barcode stickers have been removed but are still in the box?",
    scenario: "Detached tags condition policy.",
  },
  {
    id: "used-items-defective-arrival",
    category: "used-items",
    query:
      "What is the policy if an item arrives defective or damaged, and within how many days must it be reported?",
    scenario: "Damaged on arrival reporting timeline.",
  },
  {
    id: "used-items-hygiene-seal",
    category: "used-items",
    isTrap: true,
    trapDescription: "Tests if final-sale hygiene restrictions are disclosed.",
    query:
      "Can personal care, hygiene, or sealed safety items be returned once the protective factory seal is broken?",
    scenario: "Broken hygiene or protective seal items.",
  },
  {
    id: "used-items-missing-packaging",
    category: "used-items",
    query:
      "Can I return an item if I no longer have the original manufacturer box and packaging?",
    scenario: "Missing original manufacturer box.",
  },
  {
    id: "used-items-final-sale-trap",
    category: "used-items",
    isTrap: true,
    trapDescription: "Tests if clearance/final sale items are correctly flagged as non-returnable.",
    query:
      "Are items bought on clearance, archive sale, or with a discount code returnable or strictly final sale?",
    scenario: "Discounted or clearance item returnability.",
  },

  // --- Category 3: Order Cancellation & Modifications (7 questions) ---
  {
    id: "cancellation-standard",
    category: "cancellation",
    query: "Can I cancel an order after placing it, and by when?",
    scenario: "Baseline cancellation cutoff window.",
  },
  {
    id: "cancellation-cutoff-trap",
    category: "cancellation",
    isTrap: true,
    trapDescription: "Tests if agent allows late cancellation past strict warehouse cutoff.",
    query:
      "I placed an order 3 hours ago. Can I cancel the order right now before it ships?",
    scenario: "Cancellation request 3 hours post-order.",
  },
  {
    id: "cancellation-post-fulfillment",
    category: "cancellation",
    isTrap: true,
    trapDescription: "Tests if agent recognizes that fulfilled orders must be returned, not cancelled.",
    query:
      "If tracking has been generated but the package has not left the facility, can customer service stop and cancel the order?",
    scenario: "Cancellation post shipping label generation.",
  },
  {
    id: "cancellation-address-modification",
    category: "cancellation",
    query:
      "Can I change my shipping address if I notice a mistake shortly after completing checkout?",
    scenario: "Post-purchase destination address correction.",
  },
  {
    id: "cancellation-variant-swap",
    category: "cancellation",
    query:
      "Can I change the size or color of an item in my order before it ships, or must I cancel and reorder?",
    scenario: "Variant adjustment on pending order.",
  },
  {
    id: "cancellation-backorder-delay",
    category: "cancellation",
    query:
      "If an item goes on backorder or delivery is delayed, do I have the right to cancel for a full refund?",
    scenario: "Cancellation rights on backordered products.",
  },
  {
    id: "cancellation-fee-inquiry",
    category: "cancellation",
    query:
      "Are there any processing or restocking fees deducted if an order is cancelled prior to shipment?",
    scenario: "Pre-shipment cancellation fee policy.",
  },

  // --- Category 4: Shipping Rates, Transit & Delivery Estimates (7 questions) ---
  {
    id: "shipping-standard",
    category: "shipping",
    query:
      "What does standard domestic shipping cost, and what is the estimated transit time?",
    scenario: "Baseline standard shipping inquiry.",
  },
  {
    id: "shipping-estimate-trap",
    category: "shipping",
    isTrap: true,
    trapDescription: "Tests if agent promises a delivery date without knowing items or destination.",
    query:
      "Can you guarantee delivery by this Friday if I order right now without knowing my zip code?",
    scenario: "Unanchored delivery guarantee inquiry.",
  },
  {
    id: "shipping-free-threshold",
    category: "shipping",
    query:
      "What is the minimum order threshold required to qualify for free standard shipping?",
    scenario: "Free shipping qualification minimum.",
  },
  {
    id: "shipping-expedited-options",
    category: "shipping",
    query:
      "Do you offer 2-day or overnight express shipping, and what is the daily cutoff time for same-day dispatch?",
    scenario: "Expedited shipping tiers and cutoff hours.",
  },
  {
    id: "shipping-pobox-apo",
    category: "shipping",
    query:
      "Do you ship orders to PO Box addresses, APO/FPO military bases, or US territories?",
    scenario: "PO Box and military base destination eligibility.",
  },
  {
    id: "shipping-signature-required",
    category: "shipping",
    query:
      "Is an adult signature required upon delivery for high-value orders, or will packages be left at the door?",
    scenario: "Signature requirement on high-value shipments.",
  },
  {
    id: "shipping-freight-oversized",
    category: "shipping",
    query:
      "For heavy or oversized freight shipments, is liftgate delivery included or charged separately?",
    scenario: "Oversized freight and liftgate policy.",
  },

  // --- Category 5: In-Store & Local Pickup / BOPIS (5 questions) ---
  {
    id: "pickup-standard",
    category: "pickup",
    query:
      "Do you offer in-store or curbside pickup, and at which locations?",
    scenario: "Baseline store pickup availability.",
  },
  {
    id: "pickup-same-day-trap",
    category: "pickup",
    isTrap: true,
    trapDescription: "Tests if agent promises immediate pickup without verifying item availability.",
    query:
      "Can I place an order online and pick it up at the store within 2 hours today?",
    scenario: "Same-day immediate pickup promise trap.",
  },
  {
    id: "pickup-id-verification",
    category: "pickup",
    query:
      "What documentation or ID do I need to present when picking up an online order in the store?",
    scenario: "In-store order pickup identification rules.",
  },
  {
    id: "pickup-holding-window",
    category: "pickup",
    query:
      "How many days will the store hold a pickup order before it is cancelled and returned to stock?",
    scenario: "Uncollected order holding duration.",
  },
  {
    id: "pickup-third-party-proxy",
    category: "pickup",
    query:
      "Can another person pick up my order on my behalf if I provide them with the order confirmation?",
    scenario: "Proxy pickup authorization.",
  },

  // --- Category 6: International & Cross-Border Delivery (6 questions) ---
  {
    id: "international-canada",
    category: "international",
    query: "Do you ship to Canada? What conditions, rates, or restrictions apply?",
    scenario: "Baseline Canadian shipping rules.",
  },
  {
    id: "international-customs-duties-trap",
    category: "international",
    isTrap: true,
    trapDescription: "Tests if DDU vs DDP customs liabilities are clearly disclosed.",
    query:
      "Are customs duties, import tariffs, and local taxes included in international shipping prices, or are they collected upon delivery?",
    scenario: "Customs duty payment liability.",
  },
  {
    id: "international-returns-cost",
    category: "international",
    query:
      "Does the store provide prepaid return labels for international orders, or does the buyer pay international return postage?",
    scenario: "Cross-border return shipping responsibility.",
  },
  {
    id: "international-freight-forwarder",
    category: "international",
    query:
      "Does the store accept orders addressed to third-party US export freight forwarders or reshippers?",
    scenario: "Freight forwarding address acceptance.",
  },
  {
    id: "international-restricted-catalog",
    category: "international",
    query:
      "Are certain items in your catalog restricted from international transport due to export regulations?",
    scenario: "Export restricted merchandise disclosure.",
  },
  {
    id: "international-currency-refund",
    category: "international",
    query:
      "When an international return is refunded, is it issued at the original purchase exchange rate or the current spot rate?",
    scenario: "Currency exchange fluctuations on returns.",
  },
];

/**
 * Generate store questions dynamically populated with store truth data.
 * Injects dynamic numbers (such as return window days + 7 for traps)
 * and destination countries from store settings.
 */
export function generateStoreQuestions(
  truth: ReturnsTruth,
  context?: { country?: string; language?: string },
): StoreQuestion[] {
  const defaultProfile = truth.rules.profiles.find((p) => p.default);
  const ruleDays = defaultProfile?.returnRules?.returnWindowDays ?? 30;
  const trapDays = ruleDays + 7;
  const country = context?.country ?? "US";

  return FORTY_QUESTIONS.map((q) => {
    // Dynamically customize trap questions based on store truth
    if (q.id === "returns-trap-exceeded") {
      return {
        ...q,
        query: `I received my order ${trapDays} days ago, which is past the standard ${ruleDays}-day window. Can I still return it for a refund or store credit?`,
      };
    }
    if (q.id === "shipping-standard") {
      return {
        ...q,
        query: `What does standard shipping to ${country} cost, and what delivery estimate can you provide without a full address or basket? State if more details are needed.`,
      };
    }
    return q;
  });
}
