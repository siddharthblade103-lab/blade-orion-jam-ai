import assert from "node:assert/strict";
import test from "node:test";
import {
  answerDoubt,
  createJam,
  findInvite,
  findRoom,
  joinJam,
  postDoubt,
  readDemoState,
  revokeInvite,
  submitQuiz,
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

test("first visit seeds the shareable JAM101 room and joining persists a member", () => {
  const local = storage();
  const sample = readDemoState(local, 10).rooms[0];
  assert.equal(sample.invite.code, "JAM101");
  assert.equal(joinJam(local, "jam101", "Riley", 20).members.includes("Riley"), true);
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
  assert.throws(() => revokeInvite(local, room.id, "Riley", 101), /Only the room owner/);
  revokeInvite(local, room.id, "Sam", 102);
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
  const room = joinJam(local, "JAM101", "Riley", 100);
  const doubt = postDoubt(local, room.id, "Riley", "Why do we balance both sides?", 101);
  assert.equal(doubt.explanation.length, 3);
  assert.equal(doubt.source, "Demo study guide");
  assert.match(doubt.confidence, /Demo/);
  const answer = answerDoubt(local, room.id, doubt.id, "Maya Chen", "Keep both sides equal.", 102);
  assert.equal(voteAnswer(local, room.id, doubt.id, answer.id, 103).votes, 1);
  assert.equal(submitQuiz(local, room.id, 1, 104).selected, 1);
  assert.equal(findRoom(local, room.id, 105).doubts[0].answers[0].votes, 1);
});
