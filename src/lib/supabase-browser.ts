"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { demoGuide } from "./jam-demo.mjs";

let client: SupabaseClient | null = null;

export function isSupabaseConfigured() {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  );
}

function getClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) throw new Error("Supabase isn’t configured.");
  client ??= createClient(url, key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  return client;
}

export async function ensureCloudUser(displayName: string) {
  const supabase = getClient();
  const { data: { session: initialSession }, error } = await supabase.auth.getSession();
  let session = initialSession;
  if (error) throw new Error("Couldn’t read the Supabase session.");
  if (!session) {
    const result = await supabase.auth.signInAnonymously({ options: { data: { display_name: displayName } } });
    if (result.error) {
      throw new Error("Supabase is configured, but anonymous sign-in is unavailable. Enable Anonymous Sign-Ins in Supabase Auth.");
    }
    session = result.data.session;
  } else {
    const updated = await supabase.auth.updateUser({ data: { display_name: displayName } });
    if (updated.error) throw new Error("Couldn’t update your student profile.");
  }
  if (!session) throw new Error("Couldn’t start a Supabase session.");
  const profile = await supabase.from("profiles").upsert({
    id: session.user.id,
    display_name: displayName.slice(0, 32),
  });
  if (profile.error) throw new Error("Couldn’t save your Supabase profile.");
  return { supabase, userId: session.user.id };
}

function asRoom(raw: Record<string, unknown>, ownerName: string, members: { id: string; name: string }[], invite: Record<string, unknown> | null, doubts: Record<string, unknown>[]) {
  return {
    id: String(raw.id),
    subject: String(raw.name ?? ""),
    topic: String(raw.topic ?? ""),
    owner: ownerName,
    ownerIdentity: String(raw.owner_id),
    createdAt: new Date(String(raw.created_at)).getTime(),
    invite: invite
      ? {
          code: String(invite.code),
          expiresAt: new Date(String(invite.expires_at)).getTime(),
          revoked: Boolean(invite.revoked_at),
        }
      : { code: "", expiresAt: 0, revoked: true },
    inviteHistory: [],
    members: [ownerName, ...members.filter((member) => member.id !== raw.owner_id).map((member) => member.name)],
    memberIdentities: [String(raw.owner_id), ...members.filter((member) => member.id !== raw.owner_id).map((member) => member.id)],
    doubts: doubts.map((doubt) => ({
      id: String(doubt.id),
      author: String(doubt.author_name ?? "Student"),
      body: String(doubt.body),
      createdAt: new Date(String(doubt.created_at)).getTime(),
      explanation: Array.isArray(doubt.explanation) ? doubt.explanation : [],
      source: "",
      confidence: String(doubt.confidence ?? "Demo guide · uncertain"),
      answers: Array.isArray(doubt.answers) ? doubt.answers : [],
    })),
    quiz: { selected: null, correct: 1, responses: {} },
  };
}

export async function loadCloudRooms(userId: string) {
  const supabase = getClient();
  const { data: rooms, error } = await supabase.from("rooms")
    .select("id, owner_id, name, topic, created_at")
    .order("created_at", { ascending: false });
  if (error) throw new Error("Couldn’t load your Supabase rooms.");
  const mapped = await Promise.all((rooms ?? []).map(async (raw) => {
    const roomId = raw.id;
    const [membersResult, profilesResult, doubtsResult, inviteResult, quizResult] = await Promise.all([
      supabase.from("room_members").select("user_id").eq("room_id", roomId),
      supabase.from("profiles").select("id, display_name").limit(100),
      supabase.from("doubts").select("id, author_id, body, created_at, explanation, confidence").eq("room_id", roomId).order("created_at", { ascending: false }).limit(20),
      supabase.from("room_invites").select("code, expires_at, revoked_at").eq("room_id", roomId).is("revoked_at", null).order("created_at", { ascending: false }).limit(1).maybeSingle(),
      supabase.from("room_quiz_responses").select("user_id, selected_option").eq("room_id", roomId),
    ]);
    if (membersResult.error || profilesResult.error || doubtsResult.error || inviteResult.error || quizResult.error) {
      throw new Error("Couldn’t load room members or activity.");
    }
    const profiles = new Map((profilesResult.data ?? []).map((profile) => [profile.id, profile.display_name ?? "Student"]));
    const ownerName = profiles.get(raw.owner_id) ?? "Room host";
    const members = (membersResult.data ?? []).map((member) => ({
      id: member.user_id,
      name: profiles.get(member.user_id) ?? "Student",
    }));
    const doubts = await Promise.all((doubtsResult.data ?? []).map(async (doubt) => {
      const { data: answers, error: answersError } = await supabase.from("answers")
        .select("id, author_id, body, created_at")
        .eq("doubt_id", doubt.id)
        .order("created_at", { ascending: true })
        .limit(20);
      if (answersError) throw new Error("Couldn’t load room replies.");
      const authorNames = await supabase.from("profiles").select("id, display_name")
        .in("id", [doubt.author_id, ...(answers ?? []).map((answer) => answer.author_id)]);
      const names = new Map((authorNames.data ?? []).map((profile) => [profile.id, profile.display_name ?? "Student"]));
      const votes = await Promise.all((answers ?? []).map(async (answer) => {
        const { data: voterRows, count } = await supabase.from("helpful_votes")
          .select("user_id", { count: "exact" }).eq("answer_id", answer.id);
        return { id: answer.id, author: names.get(answer.author_id) ?? "Student", body: answer.body, votes: count ?? 0, voters: (voterRows ?? []).map((row) => row.user_id) };
      }));
      return {
        id: doubt.id,
        author: names.get(doubt.author_id) ?? "Student",
        author_name: names.get(doubt.author_id) ?? "Student",
        body: doubt.body,
        created_at: doubt.created_at,
        createdAt: new Date(doubt.created_at).getTime(),
        explanation: Array.isArray(doubt.explanation) ? doubt.explanation : [],
        source: "",
        confidence: doubt.confidence ?? "Demo guide · uncertain",
        answers: votes,
      };
    }));
    const invite = inviteResult.data && raw.owner_id === userId ? inviteResult.data : null;
    const room = asRoom(raw, ownerName, members, invite, doubts);
    room.quiz.responses = Object.fromEntries((quizResult.data ?? []).map((response) =>
      [response.user_id, response.selected_option]));
    return room;
  }));
  return mapped;
}

export async function createCloudJam(userId: string, subject: string, topic: string, expiresInHours: number) {
  const supabase = getClient();
  const { data: raw, error } = await supabase.from("rooms")
    .insert({ owner_id: userId, name: subject, topic })
    .select("id, owner_id, name, topic, created_at").single();
  if (error) throw new Error("Couldn’t create the Supabase Jam.");
  const invite = await supabase.rpc("create_room_invite", {
    target_room_id: raw.id,
    lifetime_hours: expiresInHours,
  });
  if (invite.error) {
    await supabase.from("rooms").delete().eq("id", raw.id);
    throw new Error("Couldn’t create an invite. Check the Supabase migration was applied.");
  }
  return loadCloudRooms(userId).then((rooms) => rooms.find((room) => room.id === raw.id) ?? {
    id: raw.id,
    subject,
    topic,
    owner: "You",
    ownerIdentity: userId,
    createdAt: Date.now(),
    invite: { code: String(invite.data), expiresAt: Date.now() + expiresInHours * 3_600_000, revoked: false },
    inviteHistory: [],
    members: ["You"],
    memberIdentities: [userId],
    doubts: [],
    quiz: { selected: null, correct: 1, responses: {} },
  });
}

export async function saveCloudExplanation(doubtId: string, steps: string[], confidence: string) {
  const supabase = getClient();
  const { error } = await supabase.from("doubts").update({
    explanation: steps.slice(0, 5),
    confidence: confidence.slice(0, 100),
  }).eq("id", doubtId);
  if (error) throw new Error("Couldn’t save the study guide to this room.");
}

export async function joinCloudJam(userId: string, code: string) {
  const supabase = getClient();
  const { data, error } = await supabase.rpc("join_room_with_invite", { invite_code: code.trim().toUpperCase() });
  const result = data as { room_id?: string; error?: string } | null;
  if (error || !result?.room_id) {
    const reason = result?.error ?? error?.message ?? "";
    if (/expired/i.test(reason)) throw new Error("This invite has expired. Ask the room owner for a new link.");
    if (/revoked|rotated/i.test(reason)) throw new Error("This invite was revoked or rotated. Ask the room owner for the latest link.");
    if (/rate_limited/i.test(reason)) throw new Error("Too many invite attempts. Please wait an hour before trying again.");
    throw new Error("That invite code isn’t valid. Check it and try again.");
  }
  const rooms = await loadCloudRooms(userId);
  const room = rooms.find((candidate) => candidate.id === result.room_id);
  if (!room) throw new Error("You joined, but the room could not be loaded.");
  return room;
}

export async function createCloudInvite(userId: string, roomId: string, hours: number) {
  const supabase = getClient();
  const { error } = await supabase.rpc("create_room_invite", {
    target_room_id: roomId,
    lifetime_hours: hours,
  });
  if (error) throw new Error("Only the room owner can rotate invites.");
  const rooms = await loadCloudRooms(userId);
  return rooms.find((room) => room.id === roomId) ?? null;
}

export async function revokeCloudInvite(userId: string, roomId: string) {
  const supabase = getClient();
  const { error } = await supabase.rpc("revoke_room_invites", { target_room_id: roomId });
  if (error) throw new Error("Only the room owner can revoke this invite.");
  const rooms = await loadCloudRooms(userId);
  return rooms.find((room) => room.id === roomId) ?? null;
}

export async function postCloudDoubt(userId: string, roomId: string, body: string) {
  const supabase = getClient();
  const { data: room, error: roomError } = await supabase.from("rooms")
    .select("topic").eq("id", roomId).single();
  if (roomError) throw new Error("Couldn’t load the Jam topic.");
  const guide = demoGuide(String(room.topic ?? "this topic"), body.trim());
  const { data, error } = await supabase.from("doubts").insert({
    room_id: roomId,
    author_id: userId,
    body: body.trim(),
    explanation: guide.steps,
    confidence: guide.confidence,
  }).select("id").single();
  if (error) throw new Error("Couldn’t post your doubt to Supabase.");
  return data.id as string;
}

export async function postCloudAnswer(userId: string, roomId: string, doubtId: string, body: string) {
  const supabase = getClient();
  const { error } = await supabase.from("answers").insert({
    room_id: roomId,
    doubt_id: doubtId,
    author_id: userId,
    body: body.trim(),
  });
  if (error) throw new Error("Couldn’t post your answer to Supabase.");
}

export async function toggleCloudVote(answerId: string) {
  const supabase = getClient();
  const { error } = await supabase.rpc("toggle_helpful_vote", { target_answer_id: answerId });
  if (error) throw new Error("Couldn’t update this helpful vote.");
}

export async function submitCloudQuiz(roomId: string, choice: number, userId: string) {
  const supabase = getClient();
  const { error } = await supabase.from("room_quiz_responses").insert({
    room_id: roomId,
    user_id: userId,
    selected_option: choice,
  });
  if (error) throw new Error("You’ve already checked in or this room is unavailable.");
}

export async function saveCloudProfileName(userId: string, displayName: string) {
  const supabase = getClient();
  const { error } = await supabase.from("profiles").upsert({
    id: userId,
    display_name: displayName.slice(0, 32),
  });
  if (error) throw new Error("Couldn’t save your profile name.");
  const update = await supabase.auth.updateUser({ data: { display_name: displayName.slice(0, 32) } });
  if (update.error) throw new Error("Couldn’t update your student profile.");
}

export async function leaveCloudJam(roomId: string, userId: string) {
  const supabase = getClient();
  const { error } = await supabase.from("room_members").delete()
    .eq("room_id", roomId).eq("user_id", userId);
  if (error) throw new Error("Couldn’t leave this Jam.");
}

export async function deleteCloudJam(roomId: string) {
  const supabase = getClient();
  const { error } = await supabase.from("rooms").delete().eq("id", roomId);
  if (error) throw new Error("Only the room owner can delete this Jam.");
}
