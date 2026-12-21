function cleanText(value, maxLength) {
  if (typeof value !== "string") return "";
  const cleaned = value.trim();
  return cleaned && cleaned.length <= maxLength ? cleaned : "";
}

export function validateGuideRequest(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const subject = cleanText(value.subject, 60);
  const topic = cleanText(value.topic, 100);
  const doubt = cleanText(value.doubt, 500);
  if (!subject || !topic || !doubt) return null;
  const replies = Array.isArray(value.replies) ? value.replies.slice(0, 5).flatMap((reply) => {
    if (!reply || typeof reply !== "object") return [];
    const author = cleanText(reply.author, 32);
    const body = cleanText(reply.body, 300);
    return author && body ? [{ author, body }] : [];
  }) : [];
  return { subject, topic, doubt, replies };
}

export function normalizeGuideAnswer(value) {
  if (typeof value !== "string" || !value.trim()) return null;
  const content = value
    .replace(/^\s*(?:sources?|citations?|references?)\s*[:：].*$/gim, "")
    .replace(/\[\d+\]/g, "")
    .replace(/\b(?:high|strong)\s+confidence\b/gi, "uncertain")
    .replace(/\bverified\b/gi, "unverified")
    .trim();
  const steps = content.split(/\n+/)
    .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*])\s*/, "").trim())
    .filter(Boolean)
    .slice(0, 5)
    .map((line) => line.slice(0, 300));
  if (!steps.length) return null;
  return {
    steps,
    confidence: "AI-generated · uncertain; verify with class notes",
    sources: [],
  };
}
