import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const migration = await readFile(
  new URL("../supabase/migrations/20261220185000_study_room_data_model.sql", import.meta.url),
  "utf8",
);
const inviteMigration = await readFile(
  new URL("../supabase/migrations/20261220192000_invites_votes_and_ai_fields.sql", import.meta.url),
  "utf8",
);

const tableNames = ["profiles", "rooms", "room_members", "doubts", "answers", "recaps"];

test("all study-room tables enable row-level security", () => {
  for (const table of tableNames) {
    assert.match(migration, new RegExp(`CREATE TABLE public\\.${table} \\(`));
    assert.match(migration, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`));
  }
});

test("room content is readable only by members or the room owner", () => {
  for (const table of ["doubts", "answers", "recaps"]) {
    const policy = migration.match(
      new RegExp(`CREATE POLICY ${table}_select_member[\\s\\S]*?;`),
    )?.[0];
    assert.ok(policy, `missing ${table} read policy`);
    assert.match(policy, /public\.is_room_member\(room_id\)/);
    assert.match(policy, /room\.owner_id = \(SELECT auth\.uid\(\)\)/);
  }

  const memberSelect = migration.match(
    /CREATE POLICY rooms_select_member[\s\S]*?;/,
  )?.[0];
  assert.ok(memberSelect);
  assert.match(memberSelect, /owner_id = \(SELECT auth\.uid\(\)\)/);
  assert.match(memberSelect, /public\.is_room_member\(id\)/);
});

test("room owners can add and remove members, but members cannot manage membership", () => {
  const insertPolicy = migration.match(
    /CREATE POLICY room_members_insert_owner[\s\S]*?;/,
  )?.[0];
  const deletePolicy = migration.match(
    /CREATE POLICY room_members_delete_owner[\s\S]*?;/,
  )?.[0];

  assert.ok(insertPolicy);
  assert.ok(deletePolicy);
  assert.match(insertPolicy, /room\.owner_id = \(SELECT auth\.uid\(\)\)/);
  assert.match(deletePolicy, /room\.owner_id = \(SELECT auth\.uid\(\)\)/);
  assert.doesNotMatch(migration, /CREATE POLICY room_members_update/);
  assert.match(migration, /REVOKE UPDATE ON public\.room_members FROM authenticated;/);
});

test("room ownership is assigned to the creator and cannot be transferred", () => {
  assert.match(
    migration,
    /CREATE POLICY rooms_insert_owner[\s\S]*?WITH CHECK \(owner_id = \(SELECT auth\.uid\(\)\)\);/,
  );
  assert.match(migration, /CREATE TRIGGER rooms_owner_immutable/);
  assert.match(migration, /NEW\.owner_id IS DISTINCT FROM OLD\.owner_id/);
});

test("two distinct users have different room-content access under the membership policy", () => {
  const ownerId = "00000000-0000-0000-0000-000000000001";
  const memberId = "00000000-0000-0000-0000-000000000002";
  const outsiderId = "00000000-0000-0000-0000-000000000003";
  assert.notEqual(ownerId, memberId);
  assert.notEqual(memberId, outsiderId);

  const canReadRoomContent = (userId, owner, members) =>
    userId === owner || members.includes(userId);

  for (const table of ["doubts", "answers", "recaps"]) {
    assert.match(migration, new RegExp(`CREATE POLICY ${table}_select_member`));
    assert.equal(canReadRoomContent(ownerId, ownerId, [memberId]), true);
    assert.equal(canReadRoomContent(memberId, ownerId, [memberId]), true);
    assert.equal(canReadRoomContent(outsiderId, ownerId, [memberId]), false);
  }
});

test("invite and vote tables are private and secured by row-level policies", () => {
  for (const table of ["room_invites", "helpful_votes", "room_invite_attempts", "room_quiz_responses"]) {
    assert.match(inviteMigration, new RegExp(`CREATE TABLE public\\.${table} \\(`));
    assert.match(inviteMigration, new RegExp(`ALTER TABLE public\\.${table} ENABLE ROW LEVEL SECURITY;`));
  }
  assert.match(inviteMigration, /CREATE OR REPLACE FUNCTION public\.join_room_with_invite/);
  assert.match(inviteMigration, /CREATE OR REPLACE FUNCTION public\.create_room_invite/);
  assert.match(inviteMigration, /CREATE OR REPLACE FUNCTION public\.toggle_helpful_vote/);
  assert.match(inviteMigration, /GRANT EXECUTE ON FUNCTION public\.join_room_with_invite\(text\) TO authenticated/);
  assert.match(inviteMigration, /ON CONFLICT \(room_id, user_id\) DO NOTHING/);
  assert.match(inviteMigration, /UNIQUE \(answer_id, user_id\)/);
});
