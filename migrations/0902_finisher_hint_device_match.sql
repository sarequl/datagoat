-- Finisher (0900–0999): a success-page payment hint from a brand-new visitor who came straight
-- back from a hosted checkout can be matched to the visitor who left for the checkout (same
-- browser, OS and window size, seen in the last 3 hours). 'device' marks such hints; the payment
-- then records metadata.matchedBy = 'device'. NULL = the hint's own visitor.
ALTER TABLE payment_hints ADD COLUMN matched_by TEXT;
