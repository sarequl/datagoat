/**
 * Device match for success-page payment hints (the last-resort link between a buyer and the
 * visit that led to the checkout).
 *
 * A payment hint (`?checkout_id=`, `?session_id=` …) normally belongs to the visitor who opened
 * the success page. When that visitor is brand new and came straight back from a hosted checkout
 * (Polar, Stripe, …), the browser most likely lost its id on the way: a private window, cleared
 * cookies, or a cookieless/GPC visitor whose IP changed during checkout. Then the visitor who
 * left for the checkout is looked up by the same browser, browser version, OS, OS version, device
 * type and window size, seen in the last 3 hours. Exactly one such visitor is required; with none
 * or several the hint keeps its own visitor. The hint (and so the payment) is marked
 * `matched_by = 'device'`.
 *
 * Cost: one read over the site's sessions of the last 6 hours (`sessions_time` index), only for
 * payment hints whose referrer is a checkout page.
 */
import type { SessionDims } from "./enrich";
import { isCheckoutHost } from "./hostnames";
import type { Identity } from "./identity";

const LOOKBACK_MS = 6 * 3_600_000;
const RECENT_MS = 3 * 3_600_000;
/** The current visitor counts as new when its first session started less than this ago. */
const NEW_VISITOR_MS = 10 * 60_000;

export interface DeviceMatchInput {
  db: D1Database;
  siteId: string;
  identity: Identity;
  referrer: string | null;
  dims: SessionDims;
  viewport: { width: number; height: number } | null;
  now: number;
}

export interface DeviceMatch {
  visitorId: string;
  sessionId: string;
  matchedBy: "device";
}

function fromCheckout(referrer: string | null): boolean {
  if (!referrer) return false;
  try {
    return isCheckoutHost(new URL(referrer).hostname);
  } catch {
    return false;
  }
}

export async function matchByDevice(input: DeviceMatchInput): Promise<DeviceMatch | null> {
  const { db, siteId, identity, dims, viewport, now } = input;
  if (!fromCheckout(input.referrer) || !viewport || !dims.ua.browser) return null;
  const { results } = await db
    .prepare(
      `SELECT visitor_id, MIN(started_at) AS first_at, MAX(last_seen_at) AS last_at,
         (SELECT s2.id FROM sessions s2 WHERE s2.site_id = s.site_id AND s2.visitor_id = s.visitor_id
           ORDER BY s2.last_seen_at DESC LIMIT 1) AS session_id
       FROM sessions s
       WHERE site_id = ? AND started_at >= ? AND device = ? AND browser IS ? AND browser_version IS ?
         AND os IS ? AND os_version IS ? AND viewport_width = ? AND viewport_height = ?
       GROUP BY visitor_id LIMIT 20`,
    )
    .bind(
      siteId,
      now - LOOKBACK_MS,
      dims.ua.device,
      dims.ua.browser,
      dims.ua.browserVersion,
      dims.ua.os,
      dims.ua.osVersion,
      viewport.width,
      viewport.height,
    )
    .all<{ visitor_id: string; first_at: number; last_at: number; session_id: string }>();
  const own = results.find((r) => r.visitor_id === identity.visitorId);
  // A visitor with an earlier history keeps the payment: only brand-new ones are re-matched.
  if (own && own.first_at < now - NEW_VISITOR_MS) return null;
  const others = results.filter(
    (r) => r.visitor_id !== identity.visitorId && r.last_at >= now - RECENT_MS && r.last_at <= now,
  );
  if (others.length !== 1) return null;
  const match = others[0] as (typeof others)[number];
  return { visitorId: match.visitor_id, sessionId: match.session_id, matchedBy: "device" };
}
