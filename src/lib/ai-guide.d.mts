export interface GuideRequest {
  subject: string;
  topic: string;
  doubt: string;
  replies: { author: string; body: string }[];
}

export interface GuideAnswer {
  steps: string[];
  confidence: string;
  sources: string[];
}

export function validateGuideRequest(value: unknown): GuideRequest | null;
export function normalizeGuideAnswer(value: unknown): GuideAnswer | null;
