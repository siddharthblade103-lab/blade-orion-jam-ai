export interface JamAnswer {
  id: string;
  author: string;
  body: string;
  votes: number;
  voters: string[];
  authorIdentity?: string;
}

export interface JamDoubt {
  id: string;
  author: string;
  body: string;
  createdAt: number;
  explanation: string[];
  source: string;
  confidence: string;
  answers: JamAnswer[];
  authorIdentity?: string;
}

export interface JamRoom {
  id: string;
  subject: string;
  topic: string;
  owner: string;
  ownerIdentity: string;
  createdAt: number;
  invite: { code: string; expiresAt: number; revoked: boolean };
  inviteHistory: { code: string; expiresAt: number; revoked: boolean }[];
  members: string[];
  memberIdentities: string[];
  doubts: JamDoubt[];
  quiz: { selected: number | null; correct: number; responses: Record<string, number> };
}

export function readDemoState(storage: Storage, now?: number): { rooms: JamRoom[] };
export function createJam(storage: Storage, details: { name: string; identity?: string; subject: string; topic: string; expiresInHours?: number }, now?: number): JamRoom;
export function joinJam(storage: Storage, code: string, name: string, now?: number, identity?: string): JamRoom;
export function findRoom(storage: Storage, roomId: string, now?: number): JamRoom | null;
export function findInvite(storage: Storage, code: string, now?: number): { room: JamRoom | null; error: string };
export function updateDemoProfile(storage: Storage, identity: string, displayName: string, now?: number): string;
export function revokeInvite(storage: Storage, roomId: string, identity: string, now?: number): JamRoom;
export function rotateInvite(storage: Storage, roomId: string, identity: string, expiresInHours?: number, now?: number): JamRoom;
export function leaveJam(storage: Storage, roomId: string, identity: string, now?: number): void;
export function deleteJam(storage: Storage, roomId: string, identity: string, now?: number): void;
export function postDoubt(storage: Storage, roomId: string, name: string, body: string, now?: number, identity?: string): JamDoubt;
export function answerDoubt(storage: Storage, roomId: string, doubtId: string, name: string, body: string, now?: number, identity?: string): JamAnswer;
export function voteAnswer(storage: Storage, roomId: string, doubtId: string, answerId: string, identity: string, now?: number): JamAnswer;
export function submitQuiz(storage: Storage, roomId: string, choice: number, identity: string, now?: number): JamRoom["quiz"];
export function setExplanation(storage: Storage, roomId: string, doubtId: string, explanation: { steps: string[]; confidence: string; sources?: string[] }, now?: number): JamDoubt;
export function demoGuide(topic: string, doubt: string): { steps: string[]; confidence: string; sources: string[]; question: string };
export function deriveRoomLearning(room: JamRoom): {
  flashcards: { front: string; back: string }[];
  weakTopics: string[];
  checkIn: { question: string; options: { text: string; source: string }[] } | null;
  recap: string;
};
export function inviteLink(code: string, origin: string): string;
