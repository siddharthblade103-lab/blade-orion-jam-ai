export interface JamAnswer {
  id: string;
  author: string;
  body: string;
  votes: number;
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
}

export interface JamRoom {
  id: string;
  subject: string;
  topic: string;
  owner: string;
  createdAt: number;
  invite: { code: string; expiresAt: number; revoked: boolean };
  members: string[];
  doubts: JamDoubt[];
  quiz: { selected: number | null; correct: number };
}

export function readDemoState(storage: Storage, now?: number): { rooms: JamRoom[] };
export function createJam(storage: Storage, details: { name: string; subject: string; topic: string; expiresInHours?: number }, now?: number): JamRoom;
export function joinJam(storage: Storage, code: string, name: string, now?: number): JamRoom;
export function findRoom(storage: Storage, roomId: string, now?: number): JamRoom | null;
export function findInvite(storage: Storage, code: string, now?: number): { room: JamRoom | null; error: string };
export function revokeInvite(storage: Storage, roomId: string, name: string, now?: number): JamRoom;
export function postDoubt(storage: Storage, roomId: string, name: string, body: string, now?: number): JamDoubt;
export function answerDoubt(storage: Storage, roomId: string, doubtId: string, name: string, body: string, now?: number): JamAnswer;
export function voteAnswer(storage: Storage, roomId: string, doubtId: string, answerId: string, now?: number): JamAnswer;
export function submitQuiz(storage: Storage, roomId: string, choice: number, now?: number): JamRoom["quiz"];
export function inviteLink(code: string, origin: string): string;
