/**
 * Polar Checkout Links store `?reference_id=` in the order metadata; the tracker fills it with the
 * visitor id, so a UUID there attributes the order.
 */
import { describe, expect, it } from "vitest";
import { normalizeOrder } from "../../../src/providers/adapters/polar";
import { visitorOrReference } from "../../../src/providers/attribution";

const VID = "370f4719-9bdc-494e-aa43-538a46976ee1";

describe("reference_id as a visitor id", () => {
  it("uses a UUID reference_id when no visitor id key is present", () => {
    expect(visitorOrReference({ reference_id: VID }).visitorId).toBe(VID);
  });

  it("prefers datafast_visitor_id / datagoat_visitor_id, and ignores non-UUID references", () => {
    const other = "b36851a6-a078-4878-9b02-53fb729b972b";
    expect(visitorOrReference({ reference_id: VID, datafast_visitor_id: other }).visitorId).toBe(
      other,
    );
    expect(visitorOrReference({ reference_id: "order-1234-abc" }).visitorId).toBeUndefined();
  });

  it("attributes a Polar order from a Checkout Link with ?reference_id=", () => {
    const batch = normalizeOrder(
      {
        id: "ord_1",
        status: "paid",
        paid: true,
        total_amount: 499,
        currency: "usd",
        checkout_id: "chk_1",
        metadata: { reference_id: VID },
        created_at: new Date().toISOString(),
      },
      Date.now(),
    );
    expect(batch.payments[0]?.visitorId).toBe(VID);
  });
});
