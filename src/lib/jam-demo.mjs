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
  const taken = new Set(rooms.flatMap((room) => [
    room.invite?.code,
    ...(room.inviteHistory ?? []).map((invite) => invite.code),
  ]).filter(Boolean).map((value) => value.toUpperCase()));
  let code;
  let attempts = 0;
  do {
    const bytes = new Uint8Array(6);
    if (globalThis.crypto?.getRandomValues) {
      globalThis.crypto.getRandomValues(bytes);
    } else {
      bytes.forEach((_, index) => {
        bytes[index] = Math.floor(Math.random() * 256);
      });
    }
    const limit = 256 - (256 % alphabet.length);
    code = Array.from(bytes, (byte) => byte < limit ? alphabet[byte % alphabet.length] : "")
      .join("");
    attempts += 1;
    if (attempts > 20) throw new Error("Could not make a unique invite code. Please try again.");
  } while (code.length !== 6 || code === "JAM101" || taken.has(code));
  return code;
}

function saveState(storage, state) {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    throw new Error("Your browser couldn’t save this change. Check available storage and try again.");
  }
  return state;
}

function newDemoState(now) {
  const sampleDoubt = {
    id: "sample-doubt-101",
    author: "Maya Chen",
    body: "Why do we subtract 3 from both sides in x + 3 = 8?",
    createdAt: now,
    explanation: [
      "Define the goal: isolate x while keeping the equation balanced.",
      "Try the inverse operation for +3, and apply it to both sides.",
      "Check by substituting the value of x back into the original equation.",
    ],
    source: "",
    confidence: "Demo guidance · uncertain",
    answers: [{
      id: "sample-answer-101",
      author: "Maya Chen",
      body: "Subtracting 3 from both sides keeps the equality balanced and leaves x by itself.",
      votes: 1,
      voters: ["sample-voter"],
    }],
  };
  return {
    version: 1,
    rooms: [{
      id: "sample-jam-101",
      subject: "Mathematics",
      topic: "Algebra · Linear equations",
      owner: "Maya Chen",
      ownerIdentity: "sample-owner",
      createdAt: now,
      invite: { code: "JAM101", expiresAt: Date.UTC(2099, 0, 1), revoked: false },
      inviteHistory: [],
      members: ["Maya Chen"],
      memberIdentities: ["sample-owner"],
      doubts: [sampleDoubt],
      quiz: { responses: {}, selected: null, correct: 1 },
    }],
    limits: { create: [], join: [] },
  };
}

function validRoom(room) {
  return room && typeof room.id === "string" &&
    typeof room.subject === "string" && typeof room.topic === "string" &&
    typeof room.owner === "string" && room.invite &&
    typeof room.invite.code === "string" && Number.isFinite(room.invite.expiresAt) &&
    Array.isArray(room.members) && Array.isArray(room.doubts);
}

export function readDemoState(storage, now = Date.now()) {
  try {
    const saved = storage.getItem(STORAGE_KEY);
    if (saved) {
      const state = JSON.parse(saved);
      if (state?.version === 1 && Array.isArray(state.rooms) && state.rooms.every(validRoom)) {
        state.rooms.forEach((room) => {
          room.inviteHistory ??= [];
          room.memberIdentities ??= room.members.map((member) => `legacy:${member.toLowerCase()}`);
          room.ownerIdentity ??= `legacy:${room.owner.toLowerCase()}`;
          room.doubts.forEach((doubt) => {
            doubt.answers ??= [];
            doubt.answers.forEach((answer) => {
              answer.voters ??= [];
              answer.votes ??= answer.voters.length;
            });
          });
          room.quiz ??= { responses: {}, selected: null, correct: 1 };
          room.quiz.responses ??= {};
        });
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

function requireText(value, label, maxLength) {
  const text = String(value ?? "").trim();
  if (!text) throw new Error(`${label} can’t be empty.`);
  if (text.length > maxLength) throw new Error(`${label} must be ${maxLength} characters or fewer.`);
  return text;
}

function identityFor(name, identity) {
  return String(identity ?? `legacy:${cleanName(name).toLowerCase()}`);
}

export function demoGuide(topic, doubt) {
  return {
    steps: [
      `Question to work through: “${doubt}”`,
      `Define the key idea this asks about ${topic}.`,
      "Try one small step: write what you already know, then connect it to the question.",
      "Check each step against your class notes or a reply from your group; this guide may be incomplete.",
    ],
    confidence: "Demo guide · uncertain",
    sources: [],
    question: doubt,
  };
}

function getRoomForInvite(state, code, now) {
  const normalized = String(code ?? "").trim().toUpperCase();
  const room = state.rooms.find((candidate) =>
    candidate.invite.code.toUpperCase() === normalized);
  if (!room && state.rooms.some((candidate) =>
    candidate.inviteHistory?.some((invite) => invite.code.toUpperCase() === normalized))) {
    throw new Error("This invite was rotated. Ask the room owner for the latest link.");
  }
  if (!room) throw new Error("That invite code isn’t valid. Check it and try again.");
  if (room.invite.revoked) throw new Error("This invite was revoked by the room owner.");
  if (room.invite.expiresAt <= now) throw new Error("This invite has expired. Ask the room owner for a new link.");
  return room;
}

export function createJam(storage, { name, subject, topic, expiresInHours = 24, identity }, now = Date.now()) {
  const state = readDemoState(storage, now);
  if (!consumeAttempt(state, "create", now)) {
    saveState(storage, state);
    throw new Error("Too many Jams created. Please try again in an hour.");
  }
  const owner = cleanName(name);
  let cleanedSubject;
  let cleanedTopic;
  try {
    requireText(name, "Name", 32);
    cleanedSubject = requireText(subject, "Subject", 60);
    cleanedTopic = requireText(topic, "Topic", 100);
  } catch (error) {
    saveState(storage, state);
    throw error;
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
    ownerIdentity: identityFor(owner, identity),
    createdAt: now,
    invite: { code: makeCode(state.rooms), expiresAt: now + Number(expiresInHours) * HOUR, revoked: false },
    inviteHistory: [],
    members: [owner],
    memberIdentities: [identityFor(owner, identity)],
    doubts: [],
    quiz: { responses: {}, selected: null, correct: 1 },
  };
  state.rooms.push(room);
  saveState(storage, state);
  return room;
}

export function joinJam(storage, code, name, now = Date.now(), identity) {
  const state = readDemoState(storage, now);
  const allowed = consumeAttempt(state, "join", now);
  if (!allowed) {
    saveState(storage, state);
    throw new Error("Too many invite attempts. Please wait an hour before trying again.");
  }
  const student = cleanName(name);
  try {
    requireText(name, "Name", 32);
  } catch (error) {
    saveState(storage, state);
    throw error;
  }
  try {
    const room = getRoomForInvite(state, code, now);
    const userIdentity = identityFor(student, identity);
    room.memberIdentities ??= room.members.map((member) => `legacy:${member.toLowerCase()}`);
    if (!room.memberIdentities.includes(userIdentity)) {
      room.memberIdentities.push(userIdentity);
      room.members.push(student);
    }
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

export function updateDemoProfile(storage, identity, displayName, now = Date.now()) {
  const name = requireText(displayName, "Name", 32);
  const state = readDemoState(storage, now);
  state.rooms.forEach((room) => {
    if (room.ownerIdentity === identity) room.owner = name;
    const memberIndex = room.memberIdentities.indexOf(identity);
    if (memberIndex >= 0) room.members[memberIndex] = name;
    room.doubts.forEach((doubt) => {
      if (doubt.authorIdentity === identity) doubt.author = name;
      doubt.answers.forEach((answer) => {
        if (answer.authorIdentity === identity) answer.author = name;
      });
    });
  });
  saveState(storage, state);
  return name;
}

export function findInvite(storage, code, now = Date.now()) {
  const state = readDemoState(storage, now);
  try {
    return { room: getRoomForInvite(state, code, now), error: "" };
  } catch (error) {
    return { room: null, error: error.message };
  }
}

export function revokeInvite(storage, roomId, identity, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  if (!room || room.ownerIdentity !== identity) throw new Error("Only the room owner can manage this invite.");
  room.invite.revoked = true;
  saveState(storage, state);
  return room;
}

export function rotateInvite(storage, roomId, identity, expiresInHours = 24, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  if (!room || room.ownerIdentity !== identity) throw new Error("Only the room owner can manage this invite.");
  if (!INVITE_DURATIONS.includes(Number(expiresInHours))) {
    throw new Error("Choose a valid invite expiration period.");
  }
  room.inviteHistory.push({ ...room.invite, rotatedAt: now });
  room.invite = {
    code: makeCode(state.rooms),
    expiresAt: now + Number(expiresInHours) * HOUR,
    revoked: false,
  };
  saveState(storage, state);
  return room;
}

export function leaveJam(storage, roomId, identity, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  if (!room) throw new Error("This Jam is no longer available.");
  if (room.ownerIdentity === identity) throw new Error("The room owner can delete the Jam instead of leaving it.");
  const index = room.memberIdentities.indexOf(identity);
  if (index < 0) throw new Error("You aren’t a member of this Jam.");
  room.memberIdentities.splice(index, 1);
  room.members.splice(index, 1);
  saveState(storage, state);
}

export function deleteJam(storage, roomId, identity, now = Date.now()) {
  const state = readDemoState(storage, now);
  const roomIndex = state.rooms.findIndex((candidate) => candidate.id === roomId);
  if (roomIndex < 0 || state.rooms[roomIndex].ownerIdentity !== identity) {
    throw new Error("Only the room owner can delete this Jam.");
  }
  if (roomId === "sample-jam-101") throw new Error("The sample Jam can’t be deleted.");
  state.rooms.splice(roomIndex, 1);
  saveState(storage, state);
}

export function postDoubt(storage, roomId, name, body, now = Date.now(), identity) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  let question;
  try {
    requireText(name, "Name", 32);
    question = requireText(body, "Doubt", 500);
  } catch (error) {
    throw error;
  }
  const userIdentity = identityFor(name, identity);
  if (!room || !room.memberIdentities?.includes(userIdentity)) throw new Error("Join this Jam before posting a doubt.");
  const doubt = {
    id: makeId(),
    author: cleanName(name),
    authorIdentity: userIdentity,
    body: question,
    createdAt: now,
    explanation: demoGuide(room.topic, question).steps,
    source: "",
    confidence: "Demo guide · uncertain",
    answers: [],
  };
  room.doubts.unshift(doubt);
  saveState(storage, state);
  return doubt;
}

export function answerDoubt(storage, roomId, doubtId, name, body, now = Date.now(), identity) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  const doubt = room?.doubts.find((candidate) => candidate.id === doubtId);
  requireText(name, "Name", 32);
  const answer = requireText(body, "Answer", 500);
  if (!room?.memberIdentities?.includes(identityFor(name, identity)) || !doubt) throw new Error("Join this Jam to answer a doubt.");
  const entry = { id: makeId(), author: cleanName(name), authorIdentity: identityFor(name, identity), body: answer, votes: 0, voters: [] };
  doubt.answers.push(entry);
  saveState(storage, state);
  return entry;
}

export function voteAnswer(storage, roomId, doubtId, answerId, identity, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  const doubt = room?.doubts.find((candidate) => candidate.id === doubtId);
  const answer = doubt?.answers.find((candidate) => candidate.id === answerId);
  if (!room?.memberIdentities?.includes(identity) || !answer) {
    throw new Error("Join this Jam to vote on an answer.");
  }
  answer.voters ??= [];
  answer.voters = answer.voters.includes(identity)
    ? answer.voters.filter((voter) => voter !== identity)
    : [...answer.voters, identity];
  answer.votes = answer.voters.length;
  saveState(storage, state);
  return answer;
}

export function submitQuiz(storage, roomId, choice, identity, now = Date.now()) {
  const state = readDemoState(storage, now);
  const room = state.rooms.find((candidate) => candidate.id === roomId);
  if (!room?.memberIdentities?.includes(identity)) throw new Error("Join this Jam before checking your understanding.");
  if (!Number.isInteger(Number(choice)) || Number(choice) < 0 || Number(choice) > 2) {
    throw new Error("Choose one of the available answers.");
  }
  if (room.quiz.responses?.[identity] !== undefined) {
    throw new Error("You’ve already checked in for this question.");
  }
  room.quiz.responses ??= {};
  room.quiz.responses[identity] = Number(choice);
  room.quiz.selected = Number(choice);
  saveState(storage, state);
  return room.quiz;
}

export function setExplanation(storage, roomId, doubtId, explanation, now = Date.now()) {
  const state = readDemoState(storage, now);
  const doubt = state.rooms.find((room) => room.id === roomId)?.doubts
    .find((candidate) => candidate.id === doubtId);
  if (!doubt) throw new Error("This doubt is no longer available.");
  doubt.explanation = explanation.steps.slice(0, 5);
  doubt.confidence = explanation.confidence;
  doubt.source = explanation.sources?.join(" · ") ?? "";
  saveState(storage, state);
  return doubt;
}

export function deriveRoomLearning(room) {
  const doubts = room.doubts ?? [];
  const sampleRoom = room.id === "sample-jam-101";
  const flashcards = doubts.map((doubt) => ({
    front: doubt.body,
    back: doubt.answers?.[0]?.body
      ? `${doubt.answers[0].body}${sampleRoom ? " (illustrative sample reply; verify it)" : ""}`
      : "No classmate reply yet. Try explaining this idea in your own words.",
  }));
  const replies = doubts.flatMap((doubt) => (doubt.answers ?? []).map((answer) => ({
    doubt: doubt.body,
    answer: answer.body,
    author: answer.author,
    votes: answer.votes,
  })));
  return {
    flashcards,
    weakTopics: doubts.map((doubt) => doubt.body),
    checkIn: replies.length >= 2 ? {
      question: `Which group reply best helps with “${replies[0].doubt}”?`,
      options: replies.slice(0, 3).map((reply) => ({
        text: reply.answer,
        source: reply.author,
      })),
    } : null,
    recap: doubts.length
      ? `${sampleRoom ? "Sample recap: " : ""}${doubts.length} room question${doubts.length === 1 ? "" : "s"} about ${room.topic}; ${replies.length} peer repl${replies.length === 1 ? "y" : "ies"}.`
      : "",
  };
}

export function inviteLink(code, origin) {
  return `${origin}/?invite=${encodeURIComponent(code)}`;
}
