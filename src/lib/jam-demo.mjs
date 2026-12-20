const STORAGE_KEY = "blade-orion-jams-v1";
const HOUR = 60 * 60 * 1000;
const RATE_WINDOW = HOUR;
const RATE_LIMITS = { create: 5, join: 10 };
const INVITE_DURATIONS = [1, 6, 24, 72, 168];

function makeId() {
  return globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function makeCode(rooms) {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code;
  do {
    const bytes = new Uint8Array(6);
    if (globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      bytes.forEach((_, index) => {
        bytes[index] = Math.floor(Math.random() * 256);
      });
    }
    code = Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  } while (code === "JAM101" || rooms.some((room) => room.invite.code === code));
  return code;
}

function saveState(storage, state) {
  storage.setItem(STORAGE_KEY, JSON.stringify(state));
  return state;
}

function newDemoState(now) {
  return {
    version: 1,
    rooms: [{
      id: "sample-jam-101",
      subject: "Mathematics",
      topic: "Algebra · Linear equations",
      owner: "Maya Chen",
      createdAt: now,
      invite: { code: "JAM101", expiresAt: Date.UTC(2099, 0, 1), revoked: false },
      members: ["Maya Chen"],
      doubts: [],
      quiz: { selected: null, correct: 1 },
    }],
    limits: { create: [], join: [] },
  };
}

export function readDemoState(storage, now = Date.now()) {
  try {
    const saved = storage.getItem(STORAGE_KEY);
    if (saved) {
      const state = JSON.parse(saved);
      if (state?.version === 1 && Array.isArray(state.rooms)) {
        if (!Array.isArray(state.limits?.create) || !Array.isArray(state.limits?.join)) {
          state.limits = { create: [], join: [] };
        }
        return state;
      }
    }
  } catch {
    // Replace unreadable demo data with a usable local sample.
  }
  return saveState(storage, newDemoState(now));
}

function consumeAttempt(state, action, now) {
  const attempts = state.limits[action].filter((time) => now - time < RATE_WINDOW);
  if (attempts.length >= RATE_LIMITS[action]) {
    state.limits[action] = attempts;
    return false;
  }
  state.limits[action] = [...attempts, now];
  return true;
}

function cleanName(value) {
  return String(value ?? "").trim().slice(0, 32);
}

function getRoomForInvite(state, code, now) {
  const normalized = String(code ?? "").trim().toUpperCase();
  const room = state.rooms.find((candidate) => candidate.invite.code === normalized);
  if (!room) throw new Error("That invite code isn’t valid. Check it and try again.");
  if (room.invite.revoked) throw new Error("This invite was revoked by the room owner.");
  if (room.invite.expiresAt <= now) throw new Error("This invite has expired. Ask the room owner for a new link.");
  return room;
}

export function createJam(storage, { name, subject, topic, expiresInHours = 24 }, now = Date.now()) {
  const state = readDemoState(storage, now);
  if (!consumeAttempt(state, "create", now)) {
    saveState(storage, state);
    throw new Error("Too many Jams created. Please try again in an hour.");
  }
  const owner = cleanName(name);
  const cleanedSubject = String(subject ?? "").trim().slice(0, 60);
  const cleanedTopic = String(topic ?? "").trim().slice(0, 100);
  if (!owner || !cleanedSubject || !cleanedTopic) {
    saveState(storage, state);
    throw new Error("Add your name, a subject, and a topic to create a Jam.");
  }
  if (!INVITE_DURATIONS.includes(Number(expiresInHours))) {
    saveState(storage, state);
    throw new Error("Choose a valid invite expiration period.");
  }

  const room = {
    id: makeId(),
    subject: cleanedSubject,
    topic: cleanedTopic,
    owner,
    createdAt: now,
    invite: { code: makeCode(state.rooms), expiresAt: now + Number(expiresInHours) * HOUR, revoked: false },
    members: [owner],
    doubts: [],
    quiz: { selected: null, correct: 1 },
  };
  state.rooms.push(room);
  saveState(storage, state);
  return room;
}

export function joinJam(storage, code, name, now = Date.now()) {
  const state = readDemoState(storage, now);
  const allowed = consumeAttempt(state, "join", now);
  if (!allowed) {
    saveState(storage, state);
    throw new Error("Too many invite attempts. Please wait an hour before trying again.");
  }
  const student = cleanName(name);
  if (!student) {
    saveState(storage, state);
    throw new Error("Enter your name before joining a Jam.");
  }
  try {
    const room = getRoomForInvite(state, code, now);
    if (!room.members.includes(student)) room.members.push(student);
    saveState(storage, state);
    return room;
  } catch (error) {
    saveState(storage, state);
    throw error;
  }
}

export function findRoom(storage, roomId, now = Date.now()) {
  return readDemoState(storage, now).rooms.find((room) => room.id === roomId) ?? null;
}

export function findInvite(storage, code, now = Date.now()) {
  const state = readDemoState(storage, now);
  try {
    return { room: getRoomForInvite(state, code, now), error: "" };
  } catch (error) {
    return { room: null, error: error.message };
  }
}

export function revokeInvite(storage, roomId, name, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  if (!room || room.owner !== cleanName(name)) throw new Error("Only the room owner can revoke this invite.");
  room.invite.revoked = true;
  saveState(storage, state);
  return room;
}

export function postDoubt(storage, roomId, name, body, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  const question = String(body ?? "").trim().slice(0, 500);
  if (!room || !room.members.includes(cleanName(name))) throw new Error("Join this Jam before posting a doubt.");
  if (!question) throw new Error("Write a question before posting your doubt.");
  const doubt = {
    id: makeId(),
    author: cleanName(name),
    body: question,
    createdAt: now,
    explanation: [
      `Start with the exact idea in your question: “${question}”`,
      `Connect it to the main concept in ${room.topic}.`,
      "Check each step against your notes, then try explaining the idea in your own words.",
    ],
    source: "Demo study guide",
    confidence: "Demo · High confidence",
    answers: [],
  };
  room.doubts.unshift(doubt);
  saveState(storage, state);
  return doubt;
}

export function answerDoubt(storage, roomId, doubtId, name, body, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  const doubt = room?.doubts.find((candidate) => candidate.id === doubtId);
  const answer = String(body ?? "").trim().slice(0, 500);
  if (!room?.members.includes(cleanName(name)) || !doubt) throw new Error("Join this Jam to answer a doubt.");
  if (!answer) throw new Error("Write an answer before posting.");
  const entry = { id: makeId(), author: cleanName(name), body: answer, votes: 0 };
  doubt.answers.push(entry);
  saveState(storage, state);
  return entry;
}

export function voteAnswer(storage, roomId, doubtId, answerId, now = Date.now()) {
  const state = readDemoState(storage, now);
  const answer = state.rooms.find((candidate) => candidate.id === roomId)
    ?.doubts.find((doubt) => doubt.id === doubtId)
    ?.answers.find((candidate) => candidate.id === answerId);
  if (!answer) throw new Error("This answer is no longer available.");
  answer.votes += 1;
  saveState(storage, state);
  return answer;
}

export function submitQuiz(storage, roomId, choice, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  if (!room) throw new Error("This Jam is no longer available.");
  room.quiz.selected = Number(choice);
  saveState(storage, state);
  return room.quiz;
}

export function inviteLink(code, origin) {
  return `${origin}/?invite=${encodeURIComponent(code)}`;
}
