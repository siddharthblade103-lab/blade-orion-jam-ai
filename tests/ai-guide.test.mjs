import assert from "node:assert/strict";
import test from "node:test";
import { normalizeGuideAnswer, validateGuideRequest } from "../src/lib/ai-guide.mjs";

test("AI request validation rejects missing and overlong fields and bounds peer context", () => {
  assert.equal(validateGuideRequest({ subject: "Biology", topic: "Cells", doubt: " " }), null);
  assert.equal(validateGuideRequest({
    subject: "B".repeat(61),
    topic: "Cells",
    doubt: "What is ATP?",
  }), null);
  const request = validateGuideRequest({
    subject: "Biology",
    topic: "Cell energy",
    doubt: "What is ATP?",
    replies: Array.from({ length: 8 }, (_, index) => ({
      author: `Student ${index}`,
      body: "A peer note",
    })),
  });
  assert.equal(request.replies.length, 5);
});

test("AI answer normalization removes fake citations and never reports high confidence", () => {
  const answer = normalizeGuideAnswer(
    "1. Define ATP for the question.\n2. High confidence: this is right [1].\nSources: invented textbook",
  );
  assert.equal(answer.steps.length, 2);
  assert.match(answer.steps[1], /uncertain/);
  assert.doesNotMatch(answer.steps.join(" "), /high confidence|\[1\]|invented textbook/i);
  assert.match(answer.confidence, /uncertain/i);
  assert.deepEqual(answer.sources, []);
  assert.equal(normalizeGuideAnswer("Sources: none"), null);
});
