import assert from "node:assert/strict";
import test from "node:test";
import {
  answerDoubt,
  createJam,
  deleteJam,
  demoGuide,
  deriveRoomLearning,
  findInvite,
  findRoom,
  joinJam,
  leaveJam,
  postDoubt,
  readDemoState,
  revokeInvite,
  rotateInvite,
  submitQuiz,
  updateDemoProfile,
  voteAnswer,
} from "../src/lib/jam-demo.mjs";

const hour = 60 * 60 * 1000;

function storage() {
  const values = new Map();
  return {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
  };
}

function storedStorage(value) {
  const local = storage();
  local.setItem("blade-orion-jams-v1", value);
  return local;
}

test("first visit seeds the shareable JAM101 room and joining persists a member", () => {
  const local = storage();
  const sample = readDemoState(local, 10).rooms[0];
  assert.equal(sample.invite.code, "JAM101");
  assert.equal(joinJam(local, "jam101", "Riley", 20, "riley-id").members.includes("Riley"), true);
  assert.equal(findRoom(local, sample.id, 30).members.includes("Riley"), true);
});

test("created invite links expire on the configured schedule", () => {
  const local = storage();
  const room = createJam(local, {
    name: "Sam",
    subject: "Physics",
    topic: "Forces",
    expiresInHours: 6,
  }, 100);
  assert.equal(findInvite(local, room.invite.code, 100 + 5 * hour).room.id, room.id);
  assert.match(findInvite(local, room.invite.code, 100 + 6 * hour).error, /expired/i);
});

test("Jam creation is rate-limited per browser", () => {
  const local = storage();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    createJam(local, {
      name: "Sam",
      subject: "Physics",
      topic: `Topic ${attempt}`,
    }, 100 + attempt);
  }
  assert.throws(() => createJam(local, {
    name: "Sam",
    subject: "Physics",
    topic: "One more topic",
  }, 105), /Too many Jams created/);
  assert.doesNotThrow(() => createJam(local, {
    name: "Sam",
    subject: "Physics",
    topic: "Later topic",
  }, 100 + hour));
});

test("only room owners can revoke invitations", () => {
  const local = storage();
  const room = createJam(local, {
    name: "Sam", subject: "Physics", topic: "Forces",
  }, 100);
  assert.throws(() => revokeInvite(local, room.id, "riley-id", 101), /Only the room owner/);
  revokeInvite(local, room.id, "legacy:sam", 102);
  assert.match(findInvite(local, room.invite.code, 103).error, /revoked/i);
});

test("invite joins are rate-limited, including invalid attempts", () => {
  const local = storage();
  for (let attempt = 0; attempt < 10; attempt += 1) {
    assert.throws(() => joinJam(local, "not-valid", "Riley", 100 + attempt), /isn’t valid/);
  }
  assert.throws(() => joinJam(local, "JAM101", "Riley", 110), /Too many invite attempts/);
  assert.equal(joinJam(local, "JAM101", "Riley", 100 + hour).members.includes("Riley"), true);
});

test("room members can post doubts, answer and vote, and submit the quiz", () => {
  const local = storage();
  const room = joinJam(local, "JAM101", "Riley", 100, "riley-id");
  const doubt = postDoubt(local, room.id, "Riley", "Why do we balance both sides?", 101, "riley-id");
  assert.equal(doubt.explanation.length, 4);
  assert.equal(doubt.source, "");
  assert.match(doubt.confidence, /uncertain/i);
  const answer = answerDoubt(local, room.id, doubt.id, "Maya Chen", "Keep both sides equal.", 102, "sample-owner");
  assert.equal(voteAnswer(local, room.id, doubt.id, answer.id, "riley-id", 103).votes, 1);
  assert.equal(voteAnswer(local, room.id, doubt.id, answer.id, "riley-id", 104).votes, 0);
  assert.equal(submitQuiz(local, room.id, 1, "riley-id", 105).selected, 1);
  assert.throws(() => submitQuiz(local, room.id, 9, "riley-id", 106), /Choose one/);
  assert.equal(findRoom(local, room.id, 107).doubts[0].answers[0].votes, 0);
});

test("non-algebra Jams derive recap and flashcards only from their own content", () => {
  const local = storage();
  const room = createJam(local, {
    name: "Riley",
    identity: "riley-id",
    subject: "Biology",
    topic: "Cell energy",
  }, 100);
  let learning = deriveRoomLearning(room);
  assert.equal(learning.checkIn, null);
  assert.equal(learning.recap, "");
  assert.deepEqual(learning.flashcards, []);
  const doubt = postDoubt(local, room.id, "Riley", "What does ATP do?", 101, "riley-id");
  learning = deriveRoomLearning(findRoom(local, room.id, 102));
  assert.match(learning.flashcards[0].front, /ATP/);
  assert.match(learning.weakTopics[0], /ATP/);
  assert.match(learning.recap, /Cell energy/);
  assert.doesNotMatch(JSON.stringify(learning), /quadratic|x\^2|x²|x\+3/i);
  assert.equal(doubt.source, "");
  answerDoubt(local, room.id, doubt.id, "Riley", "ATP stores usable energy.", 103, "riley-id");
  assert.equal(deriveRoomLearning(findRoom(local, room.id, 104)).checkIn, null);
  answerDoubt(local, room.id, doubt.id, "Maya", "It transfers energy for cell processes.", 105, "riley-id");
  learning = deriveRoomLearning(findRoom(local, room.id, 106));
  assert.equal(learning.checkIn.options.length, 2);
  assert.match(learning.checkIn.options[0].text, /ATP/);
  assert.doesNotMatch(JSON.stringify(learning), /quadratic|x\^2|x²|x\+3/i);
});

test("demo explanations stay uncertain and never invent sources", () => {
  const guide = demoGuide("Cell energy", "What does ATP do?");
  assert.match(guide.steps.join(" "), /Cell energy/);
  assert.match(guide.steps.join(" "), /What does ATP do\?/);
  assert.match(guide.confidence, /uncertain/i);
  assert.deepEqual(guide.sources, []);
  assert.doesNotMatch(guide.confidence, /high confidence/i);
});

test("corrupted and old-version storage recover to the sample room", () => {
  for (const value of ["{not json", JSON.stringify({ version: 0, rooms: [] }), JSON.stringify({ version: 1, rooms: [null] })]) {
    const local = storedStorage(value);
    assert.equal(readDemoState(local, 10).rooms[0].invite.code, "JAM101");
  }
});

test("duplicate joins by one identity do not duplicate members", () => {
  const local = storage();
  const first = joinJam(local, "JAM101", "Riley", 100, "riley-id");
  const second = joinJam(local, "JAM101", "Riley", 101, "riley-id");
  assert.equal(second.memberIdentities.filter((id) => id === "riley-id").length, 1);
  assert.equal(second.members.filter((member) => member === "Riley").length, 1);
  assert.equal(first.members.length, 2);
});

test("rotated invites reject old links and owner-only room actions are enforced", () => {
  const local = storage();
  const room = createJam(local, { name: "Sam", identity: "sam-id", subject: "Physics", topic: "Motion" }, 100);
  const previous = room.invite.code;
  assert.throws(() => rotateInvite(local, room.id, "guest-id", 24, 101), /Only the room owner/);
  const rotated = rotateInvite(local, room.id, "sam-id", 6, 102);
  assert.notEqual(rotated.invite.code, previous);
  assert.match(findInvite(local, previous, 103).error, /rotated/i);
  assert.equal(findInvite(local, rotated.invite.code, 103).room.id, room.id);
  assert.throws(() => deleteJam(local, room.id, "guest-id"), /Only the room owner/);
  assert.throws(() => leaveJam(local, room.id, "sam-id"), /owner can delete/);
});

test("leave, delete, rename, storage quota, and invalid input are handled", () => {
  const local = storage();
  const room = createJam(local, { name: "Sam", identity: "sam-id", subject: "Science", topic: "Cells" }, 100);
  joinJam(local, room.invite.code, "Riley", 101, "riley-id");
  updateDemoProfile(local, "riley-id", "Riley B", 102);
  leaveJam(local, room.id, "riley-id", 103);
  assert.equal(findRoom(local, room.id, 104).members.includes("Riley B"), false);
  assert.throws(() => createJam(local, { name: "  ", subject: "Science", topic: "Cells" }, 105), /Name can’t be empty/);
  assert.throws(() => postDoubt(local, room.id, "Sam", "   ", 106, "sam-id"), /Doubt can’t be empty/);
  assert.throws(() => postDoubt(local, room.id, "Sam", "x".repeat(501), 106, "sam-id"), /500 characters/);
  deleteJam(local, room.id, "sam-id", 107);
  assert.equal(findRoom(local, room.id, 108), null);
  const fullStorage = {
    getItem: () => null,
    setItem: () => { throw new Error("quota"); },
  };
  assert.throws(() => readDemoState(fullStorage, 10), /couldn’t save/i);
});
