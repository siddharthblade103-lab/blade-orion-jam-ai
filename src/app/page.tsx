"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import {
  answerDoubt,
  createJam,
  deleteJam,
  deriveRoomLearning,
  inviteLink,
  joinJam,
  leaveJam,
  postDoubt,
  readDemoState,
  revokeInvite,
  rotateInvite,
  setExplanation,
  submitQuiz,
  updateDemoProfile,
  voteAnswer,
  type JamRoom,
} from "../lib/jam-demo.mjs";
import {
  createCloudInvite,
  createCloudJam,
  deleteCloudJam,
  ensureCloudUser,
  isSupabaseConfigured,
  joinCloudJam,
  leaveCloudJam,
  loadCloudRooms,
  postCloudAnswer,
  postCloudDoubt,
  revokeCloudInvite,
  saveCloudExplanation,
  saveCloudProfileName,
  submitCloudQuiz,
  toggleCloudVote,
} from "../lib/supabase-browser";

type Screen = "home" | "create" | "join" | "room";

export default function Home() {
  const [ready, setReady] = useState(false);
  const [name, setName] = useState("Alex");
  const [identity, setIdentity] = useState("");
  const [usingCloud, setUsingCloud] = useState(false);
  const [rooms, setRooms] = useState<JamRoom[]>([]);
  const [screen, setScreen] = useState<Screen>("home");
  const [activeRoomId, setActiveRoomId] = useState("");
  const [createSubject, setCreateSubject] = useState("");
  const [createTopic, setCreateTopic] = useState("");
  const [expiresInHours, setExpiresInHours] = useState(24);
  const [inviteCode, setInviteCode] = useState("");
  const [doubtText, setDoubtText] = useState("");
  const [answerDrafts, setAnswerDrafts] = useState<Record<string, string>>({});
  const [quizChoice, setQuizChoice] = useState<number | null>(null);
  const [revealedCards, setRevealedCards] = useState<number[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [now, setNow] = useState(0);
  const [aiConfigured, setAiConfigured] = useState(false);
  const [aiPendingDoubts, setAiPendingDoubts] = useState<string[]>([]);

  useEffect(() => {
    const initialize = window.setTimeout(async () => {
      let studentName = "Alex";
      let savedIdentity = "";
      let initialRooms: JamRoom[] = [];
      try {
        const savedName = window.localStorage.getItem("blade-orion-student-name");
        studentName = savedName || "Alex";
        setName(studentName);
        savedIdentity = window.localStorage.getItem("blade-orion-student-id") ?? "";
        if (!savedIdentity) {
          savedIdentity = globalThis.crypto?.randomUUID?.() ??
            `demo-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
          window.localStorage.setItem("blade-orion-student-id", savedIdentity);
        }
        initialRooms = readDemoState(window.localStorage).rooms;
        if (isSupabaseConfigured()) {
          try {
            const cloudUser = await ensureCloudUser(studentName);
            savedIdentity = cloudUser.userId;
            initialRooms = await loadCloudRooms(cloudUser.userId);
            setUsingCloud(true);
          } catch (caught) {
            setError(`${caught instanceof Error ? caught.message : "Supabase is unavailable."} Showing local Demo mode; invites will not work across devices.`);
          }
        }
        const code = new URLSearchParams(window.location.search).get("invite");
        if (code) {
          setInviteCode(code);
          setScreen("join");
        }
      } catch {
        setError("This browser couldn’t load or save local demo data. Check storage permissions and reload.");
      }
      setIdentity(savedIdentity);
      setRooms(initialRooms);
      setNow(Date.now());
      setReady(true);
    }, 0);
    fetch("/api/ai/explain", { method: "GET" })
      .then((response) => response.ok ? response.json() : null)
      .then((data) => setAiConfigured(data?.configured === true))
      .catch(() => setAiConfigured(false));
    const clock = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => {
      window.clearTimeout(initialize);
      window.clearInterval(clock);
    };
  }, []);

  const activeRoom = useMemo(
    () => rooms.find((room) => room.id === activeRoomId) ?? null,
    [rooms, activeRoomId],
  );
  const ownRooms = rooms.filter((room) =>
    room.memberIdentities?.includes(identity) || room.ownerIdentity === identity);
  const learning = activeRoom ? deriveRoomLearning(activeRoom) : null;
  const link = activeRoom
    ? activeRoom.invite.code ? inviteLink(activeRoom.invite.code, typeof window === "undefined" ? "" : window.location.origin) : ""
    : "";
  const remaining = activeRoom ? Math.max(0, activeRoom.invite.expiresAt - now) : 0;
  const inviteExpired = remaining === 0;

  async function refreshRooms() {
    try {
      setRooms(usingCloud ? await loadCloudRooms(identity) : readDemoState(window.localStorage).rooms);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save this change.");
    }
  }

  function resetMessages() {
    setError("");
    setNotice("");
  }

  function changeStudentName(value: string) {
    setName(value.slice(0, 32));
  }

  function saveStudentProfile() {
    const updated = name.trim().slice(0, 32);
    if (!updated) {
      setError("Name can’t be empty.");
      return;
    }
    setName(updated);
    try {
      if (usingCloud) {
        void saveCloudProfileName(identity, updated)
          .then(() => refreshRooms())
          .catch((caught: unknown) =>
            setError(caught instanceof Error ? caught.message : "Couldn’t save your profile name."));
      } else {
        updateDemoProfile(window.localStorage, identity, updated);
        window.localStorage.setItem("blade-orion-student-name", updated);
        setRooms(readDemoState(window.localStorage).rooms);
      }
    } catch {
      setError("This browser couldn’t save your profile name. Check available storage.");
    }
  }

  function openRoom(roomId: string) {
    setActiveRoomId(roomId);
    setScreen("room");
    setQuizChoice(null);
    setRevealedCards([]);
    resetMessages();
  }

  function openJoin(code = "") {
    setInviteCode(code);
    setScreen("join");
    resetMessages();
  }

  async function handleCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    resetMessages();
    try {
      const studentName = name.trim().slice(0, 32);
      setName(studentName);
      if (!studentName) throw new Error("Name can’t be empty.");
      if (!createSubject.trim() || createSubject.trim().length > 60) throw new Error("Enter a subject of 1–60 characters.");
      if (!createTopic.trim() || createTopic.trim().length > 100) throw new Error("Enter a topic of 1–100 characters.");
      let room: JamRoom;
      if (usingCloud) {
        await saveCloudProfileName(identity, studentName);
        room = await createCloudJam(identity, createSubject, createTopic, expiresInHours);
      } else {
        window.localStorage.setItem("blade-orion-student-name", studentName);
        room = createJam(window.localStorage, {
          name: studentName,
          identity,
          subject: createSubject,
          topic: createTopic,
          expiresInHours,
        });
      }
      await refreshRooms();
      openRoom(room.id);
      setNotice("Your Jam is ready. Share the invite with your classmates.");
      setCreateSubject("");
      setCreateTopic("");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not create this Jam.");
    }
  }

  async function handleJoin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    resetMessages();
    try {
      const studentName = name.trim().slice(0, 32);
      setName(studentName);
      if (!studentName) throw new Error("Name can’t be empty.");
      let room: JamRoom;
      if (usingCloud) {
        await saveCloudProfileName(identity, studentName);
        room = await joinCloudJam(identity, inviteCode);
      } else {
        window.localStorage.setItem("blade-orion-student-name", studentName);
        room = joinJam(window.localStorage, inviteCode, studentName, Date.now(), identity);
      }
      await refreshRooms();
      openRoom(room.id);
      setNotice(`You joined ${room.topic}. Welcome to the Jam!`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not join this Jam.");
    }
  }

  async function copyInvite() {
    if (!link || inviteExpired || activeRoom?.invite.revoked) return;
    resetMessages();
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Copy isn’t available here. Select and copy the invite link below.");
    }
  }

  async function handlePostDoubt(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!activeRoom) return;
    resetMessages();
    try {
      let doubtId: string;
      let question: string;
      if (usingCloud) {
        doubtId = await postCloudDoubt(identity, activeRoom.id, doubtText);
        question = doubtText.trim();
      } else {
        const doubt = postDoubt(window.localStorage, activeRoom.id, name, doubtText, Date.now(), identity);
        doubtId = doubt.id;
        question = doubt.body;
      }
      await refreshRooms();
      setDoubtText("");
      setNotice(aiConfigured
        ? "Your doubt is posted. Getting an AI-generated study guide; verify it with your notes."
        : "Your doubt is posted with an uncertain demo study guide.");
      if (aiConfigured) {
        setAiPendingDoubts((pending) => [...pending, doubtId]);
        try {
          const response = await fetch("/api/ai/explain", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              subject: activeRoom.subject,
              topic: activeRoom.topic,
              doubt: question,
              replies: activeRoom.doubts.flatMap((item) =>
                item.answers.map((answer) => ({ author: answer.author, body: answer.body })),
              ).slice(0, 5),
            }),
          });
          if (!response.ok) throw new Error("The AI guide is unavailable right now.");
          const explanation = await response.json();
          if (usingCloud) {
            await saveCloudExplanation(doubtId, explanation.steps, explanation.confidence);
          } else {
            setExplanation(window.localStorage, activeRoom.id, doubtId, explanation);
          }
          await refreshRooms();
          setNotice("AI-generated guide ready. Please verify it with your class notes.");
        } catch {
          setNotice("Your uncertain demo study guide is ready; the AI service was unavailable.");
        } finally {
          setAiPendingDoubts((pending) => pending.filter((id) => id !== doubtId));
        }
      }
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not post your doubt.");
    }
  }

  async function handleAnswer(event: FormEvent<HTMLFormElement>, doubtId: string) {
    event.preventDefault();
    if (!activeRoom) return;
    resetMessages();
    try {
      if (usingCloud) await postCloudAnswer(identity, activeRoom.id, doubtId, answerDrafts[doubtId] ?? "");
      else answerDoubt(window.localStorage, activeRoom.id, doubtId, name, answerDrafts[doubtId] ?? "", now, identity);
      await refreshRooms();
      setAnswerDrafts((drafts) => ({ ...drafts, [doubtId]: "" }));
      setNotice("Your answer was added.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not post your answer.");
    }
  }

  async function handleQuiz() {
    if (!activeRoom || quizChoice === null) return;
    resetMessages();
    try {
      if (usingCloud) await submitCloudQuiz(activeRoom.id, quizChoice, identity);
      else submitQuiz(window.localStorage, activeRoom.id, quizChoice, identity);
      await refreshRooms();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not save your quiz answer.");
    }
  }

  async function handleRevoke() {
    if (!activeRoom) return;
    resetMessages();
    try {
      if (usingCloud) await revokeCloudInvite(identity, activeRoom.id);
      else revokeInvite(window.localStorage, activeRoom.id, identity);
      await refreshRooms();
      setNotice("Invite revoked. New students can no longer join with this link.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not revoke this invite.");
    }

  }

  async function handleRotateInvite() {
    if (!activeRoom) return;
    resetMessages();
    try {
      if (usingCloud) await createCloudInvite(identity, activeRoom.id, expiresInHours);
      else rotateInvite(window.localStorage, activeRoom.id, identity, expiresInHours);
      await refreshRooms();
      setNotice("A new invite is ready. The previous link has been rotated.");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not rotate this invite.");
    }
  }

  async function handleLeaveOrDelete() {
    if (!activeRoom) return;
    resetMessages();
    try {
      if (activeRoom.ownerIdentity === identity) {
        if (usingCloud) await deleteCloudJam(activeRoom.id);
        else deleteJam(window.localStorage, activeRoom.id, identity);
        setNotice("Your Jam was deleted.");
      } else {
        if (usingCloud) await leaveCloudJam(activeRoom.id, identity);
        else leaveJam(window.localStorage, activeRoom.id, identity);
        setNotice("You left this Jam.");
      }
      await refreshRooms();
      setActiveRoomId("");
      setScreen("home");
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Could not leave this Jam.");
    }
  }

  if (!ready) {
    return <main className="demo-shell loading-screen" aria-label="Loading demo">Loading your study space…</main>;
  }

  return (
    <>
      <a className="skip-link" href="#main-content">Skip to content</a>
      <header className="site-header demo-header">
        <a aria-label="Blade Orion Jam AI home" className="brand" href="#main-content" onClick={(event) => {
          event.preventDefault();
          setScreen("home");
          resetMessages();
        }}>
          <span aria-hidden="true" className="brand-mark"><span /><span /><span /></span>
          <span className="brand-name">blade orion <span>jam ai</span></span>
        </a>
        <span className={usingCloud ? "demo-badge cloud-badge" : "demo-badge"}><span aria-hidden="true" />{usingCloud ? "Supabase · Shared rooms" : "Demo mode · Saved on this device"}</span>
      </header>

      <main className="demo-shell" id="main-content">
        {(error || notice) && (
          <p className={error ? "feedback feedback-error" : "feedback feedback-success"} role={error ? "alert" : "status"}>
            {error || notice}
          </p>
        )}

        {screen === "home" && (
          <>
            <section className="demo-hero">
              <div>
                <p className="eyebrow"><span aria-hidden="true" className="status-dot" /> A quieter way to figure it out together</p>
                <h1>Bring one doubt.<br />Leave with an <em>aha.</em></h1>
                <p className="demo-lede">Make a small study room around one topic. Share an invite, ask questions, and learn at your own pace.</p>
                <div className="hero-actions">
                  <button className="button button-primary" onClick={() => { setScreen("create"); resetMessages(); }}>Create a Jam <span aria-hidden="true">↗</span></button>
                  <button className="button button-secondary" onClick={() => openJoin()}>Join with a code <span aria-hidden="true">→</span></button>
                </div>
              </div>
              <aside aria-label="Demo student profile" className="profile-card">
                <span aria-hidden="true" className="profile-spark">✳</span>
                <p className="eyebrow">Your demo profile</p>
                <label htmlFor="student-name">Name your classmates will see</label>
                <input id="student-name" autoComplete="nickname" maxLength={32} onBlur={saveStudentProfile} onChange={(event) => changeStudentName(event.target.value)} value={name} />
                <small>This device keeps your profile and Jams in local storage.</small>
              </aside>
            </section>

            <section className="home-section" aria-labelledby="your-jams-title">
              <div className="section-heading">
                <div><p className="eyebrow">Your little study corner</p><h2 id="your-jams-title">Your Jams</h2></div>
                <span className="sample-label">{ownRooms.length} {ownRooms.length === 1 ? "room" : "rooms"}</span>
              </div>
              {ownRooms.length ? (
                <div className="room-grid">
                  {ownRooms.map((room, index) => (
                    <article className={`room-card room-tone-${index % 3}`} key={room.id}>
                      <div className="room-card-art" aria-hidden="true"><span>{room.subject.slice(0, 1).toUpperCase()}</span></div>
                      <div className="room-card-body">
                        <p className="topic-subject">{room.subject}</p>
                        <h3>{room.topic}</h3>
                        <p>{room.members.length} {room.members.length === 1 ? "student" : "students"} · {room.doubts.length} {room.doubts.length === 1 ? "doubt" : "doubts"}</p>
                        <button className="text-button" onClick={() => openRoom(room.id)}>Open room <span aria-hidden="true">→</span></button>
                      </div>
                    </article>
                  ))}
                </div>
              ) : (
                <div className="empty-state">
                  <span aria-hidden="true" className="empty-mark">?</span>
                  <div><h3>Your next “aha” starts here.</h3><p>Create a focused room or try the sample invite <strong>JAM101</strong>.</p></div>
                  <button className="button button-secondary" onClick={() => openJoin("JAM101")}>Try the sample <span aria-hidden="true">→</span></button>
                </div>
              )}
            </section>

            <section className="how-section" aria-labelledby="how-title">
              <p className="eyebrow">Made for learning together</p>
              <h2 id="how-title">One topic, a few good questions.</h2>
              <div className="how-grid">
                <article><span aria-hidden="true">01</span><h3>Make it focused</h3><p>Choose one subject and topic. Your room stays private to people with the invite.</p></article>
                <article><span aria-hidden="true">02</span><h3>Work it through</h3><p>Post a doubt, compare answers, and try a quick understanding check.</p></article>
                <article><span aria-hidden="true">03</span><h3>Keep the useful bits</h3><p>Leave with bite-sized flashcards and a gentle nudge toward tricky concepts.</p></article>
              </div>
            </section>
          </>
        )}

        {screen === "create" && (
          <section aria-labelledby="form-title" className="form-panel">
            <button className="back-button" onClick={() => { setScreen("home"); resetMessages(); }}>← Back to your Jams</button>
            <p className="eyebrow">A small room for a big question</p>
            <h1 id="form-title">Start a new Jam.</h1>
            <p className="panel-lede">Pick one topic to keep the conversation focused. Your invite is private and expires when you choose.</p>
            <form className="jam-form" onSubmit={handleCreate}>
              <label htmlFor="create-subject">Subject <span>e.g. Biology</span></label>
              <input autoComplete="off" id="create-subject" maxLength={60} onChange={(event) => setCreateSubject(event.target.value)} placeholder="What are you studying?" required value={createSubject} />
              <label htmlFor="create-topic">Topic <span>e.g. Cell energy</span></label>
              <input autoComplete="off" id="create-topic" maxLength={100} onChange={(event) => setCreateTopic(event.target.value)} placeholder="Narrow it down to one idea" required value={createTopic} />
              <label htmlFor="invite-expiry">Invite expires after</label>
              <select id="invite-expiry" onChange={(event) => setExpiresInHours(Number(event.target.value))} value={expiresInHours}>
                <option value={1}>1 hour</option>
                <option value={6}>6 hours</option>
                <option value={24}>24 hours</option>
                <option value={72}>3 days</option>
                <option value={168}>7 days</option>
              </select>
              <button className="button button-primary form-submit" type="submit">Create your Jam <span aria-hidden="true">→</span></button>
            </form>
            <p className="privacy-note"><span aria-hidden="true">✦</span> Only people with your invite can join. Demo data stays in this browser.</p>
          </section>
        )}

        {screen === "join" && (
          <section aria-labelledby="form-title" className="form-panel join-panel">
            <button className="back-button" onClick={() => { setScreen("home"); resetMessages(); }}>← Back to your Jams</button>
            <p className="eyebrow">A friend saved you a seat</p>
            <h1 id="form-title">Join a Jam.</h1>
            <p className="panel-lede">Enter the invite code your classmate shared. You can also try our sample room with <strong>JAM101</strong>.</p>
            <form className="jam-form" onSubmit={handleJoin}>
              <label htmlFor="join-code">Invite code</label>
              <input autoCapitalize="characters" autoComplete="off" id="join-code" maxLength={32} onChange={(event) => setInviteCode(event.target.value.toUpperCase())} placeholder="e.g. JAM101" required value={inviteCode} />
              <button className="button button-primary form-submit" type="submit">Join this Jam <span aria-hidden="true">→</span></button>
            </form>
            <p className="privacy-note"><span aria-hidden="true">✦</span> Expired or revoked? Ask the room owner to share a fresh invite.</p>
          </section>
        )}

        {screen === "room" && activeRoom && (
          <section className="room-view" aria-labelledby="room-title">
            <button className="back-button" onClick={() => { setScreen("home"); refreshRooms(); resetMessages(); }}>← Your Jams</button>
            <div className="room-heading">
              <div>
                <p className="eyebrow">{activeRoom.subject} · Private study room</p>
                <h1 id="room-title">{activeRoom.topic}</h1>
                <p className="room-byline">Started by {activeRoom.owner} · {activeRoom.members.length} {activeRoom.members.length === 1 ? "student" : "students"}</p>
              </div>
              <span aria-label="Local demo room" className="room-status"><span aria-hidden="true" /> Demo room</span>
            </div>

            <div className="room-layout">
              <div className="room-main-column">
                {activeRoom.id === "sample-jam-101" && (
                  <p className="sample-room-notice" role="note">Sample Jam · The starter math question and reply are illustrative. New activity is local demo content.</p>
                )}
                <section className="room-card-panel invite-panel" aria-labelledby="invite-title">
                  <div className="panel-title-row"><div><p className="eyebrow">Bring your study buddies</p><h2 id="invite-title">Your invite link</h2></div><span className="expiry-pill">{activeRoom.invite.revoked ? "Revoked" : inviteExpired ? "Expired" : `Expires ${new Date(activeRoom.invite.expiresAt).toLocaleDateString()}`}</span></div>
                  {usingCloud ? (
                    <p className="invite-cloud-note"><strong>Shared invite:</strong> signed-in classmates can open this link on another device until it expires. Anonymous Supabase sessions are used for this pilot.</p>
                  ) : (
                    <p className="invite-demo-warning"><strong>Demo mode limitation:</strong> this link works only in browser profiles that already contain this Jam. Classmates on another device or a cleared browser cannot join. This is not a real cross-device invite.</p>
                  )}
                  <div className="invite-link-row">
                    <input aria-label="Invite link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
                    <button className="button button-primary" disabled={inviteExpired || activeRoom.invite.revoked} onClick={copyInvite}>{copied ? "Copied!" : "Copy link"}</button>
                  </div>
                  {!activeRoom.invite.code && <p className="invite-warning">Only the room owner can copy or manage this invite.</p>}
                  {activeRoom.ownerIdentity === identity && (
                    <div className="invite-owner-controls">
                      <label htmlFor="rotate-expiry">New invite expires after</label>
                      <select id="rotate-expiry" onChange={(event) => setExpiresInHours(Number(event.target.value))} value={expiresInHours}>
                        <option value={1}>1 hour</option><option value={6}>6 hours</option><option value={24}>24 hours</option><option value={72}>3 days</option><option value={168}>7 days</option>
                      </select>
                      <button className="text-button" onClick={handleRotateInvite}>Rotate invite</button>
                      {!activeRoom.invite.revoked && <button className="text-button danger-button" onClick={handleRevoke}>Revoke invite</button>}
                    </div>
                  )}
                  {activeRoom.invite.revoked && <p className="invite-warning" role="status">This invite has been revoked. New classmates can’t join with it.</p>}
                  {!activeRoom.invite.revoked && inviteExpired && <p className="invite-warning" role="status">This invite has expired. Create a new Jam to share another invite.</p>}
                </section>

                <section className="room-card-panel doubt-panel" aria-labelledby="doubts-title">
                  <div className="panel-title-row"><div><p className="eyebrow">Curiosity belongs here</p><h2 id="doubts-title">Doubts &amp; ideas</h2></div><span className="sample-label">{activeRoom.doubts.length} {activeRoom.doubts.length === 1 ? "question" : "questions"}</span></div>
                  <form className="doubt-form" onSubmit={handlePostDoubt}>
                    <label className="visually-hidden" htmlFor="doubt-input">What are you stuck on?</label>
                    <textarea id="doubt-input" maxLength={500} onChange={(event) => setDoubtText(event.target.value)} placeholder="What are you stuck on? Ask in your own words…" required rows={3} value={doubtText} />
                    <div className="form-foot"><small>One question at a time · {doubtText.length}/500</small><button className="button button-primary" type="submit">Post a doubt <span aria-hidden="true">→</span></button></div>
                  </form>
                  {activeRoom.doubts.length ? (
                    <div className="doubt-list">
                      {activeRoom.doubts.map((doubt) => (
                        <article className="doubt-card" key={doubt.id}>
                          <div className="author-line"><span className="avatar">{doubt.author.slice(0, 1).toUpperCase()}</span><strong>{doubt.author}</strong><time>{new Date(doubt.createdAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</time></div>
                          <h3>{doubt.body}</h3>
                          <div className="explanation-box">
                            <div className="answer-label-row"><strong>{aiPendingDoubts.includes(doubt.id) ? "Preparing a study guide…" : "Study guide · check with your notes"}</strong><span className="confidence-chip">{doubt.confidence}</span></div>
                            <ol>{doubt.explanation.map((step, index) => <li key={`${doubt.id}-step-${index}`}>{step}</li>)}</ol>
                            {doubt.source && <span className="source-chip">↗ {doubt.source}</span>}
                            {doubt.answers.length > 0 && <div className="reply-sources"><strong>Room replies to compare</strong>{doubt.answers.slice(0, 3).map((answer) => <span className="source-chip" key={answer.id}>↗ Reply from {answer.author}{activeRoom.id === "sample-jam-101" ? " · sample" : ""}</span>)}</div>}
                          </div>
                          <div className="answers-list">
                            {doubt.answers.map((answer) => (
                              <div className="peer-answer" key={answer.id}>
                                <div><strong>{answer.author}</strong><p>{answer.body}</p></div>
                                <button aria-label={`${answer.voters?.includes(identity) ? "Remove helpful vote" : "Mark helpful"} for answer by ${answer.author}; ${answer.votes} votes`} aria-pressed={answer.voters?.includes(identity) ?? false} className="vote-button" onClick={() => {
                                  const update = usingCloud
                                    ? toggleCloudVote(answer.id).then(() => refreshRooms())
                                    : Promise.resolve(voteAnswer(window.localStorage, activeRoom.id, doubt.id, answer.id, identity)).then(() => refreshRooms());
                                  void update.catch((caught: unknown) => setError(caught instanceof Error ? caught.message : "Could not update vote."));
                                }}>{answer.voters?.includes(identity) ? "✓" : "♡"} <span>{answer.votes}</span></button>
                              </div>
                            ))}
                          </div>
                          <form className="answer-form" onSubmit={(event) => handleAnswer(event, doubt.id)}>
                            <label className="visually-hidden" htmlFor={`answer-${doubt.id}`}>Add an answer</label>
                            <input id={`answer-${doubt.id}`} maxLength={500} onChange={(event) => setAnswerDrafts((drafts) => ({ ...drafts, [doubt.id]: event.target.value }))} placeholder="Add a helpful thought…" value={answerDrafts[doubt.id] ?? ""} />
                            <button className="text-button" type="submit">Reply <span aria-hidden="true">→</span></button>
                          </form>
                        </article>
                      ))}
                    </div>
                  ) : (
                    <div className="quiet-empty"><span aria-hidden="true">✳</span><p>No doubts yet. Start with the question you’ve been carrying around.</p></div>
                  )}
                </section>

                <section className="room-card-panel quiz-panel" aria-labelledby="quiz-title">
                  <p className="eyebrow">A tiny check-in · based on your room</p><h2 id="quiz-title">What makes sense to you?</h2>
                  {learning?.checkIn ? (
                    <>
                      <p className="quiz-question">{learning.checkIn.question}</p>
                      <fieldset className="quiz-options">
                        <legend className="visually-hidden">Choose one room reply</legend>
                        {learning.checkIn.options.map((option, index) => (
                          <label className="quiz-option" key={`${index}-${option.text}`}>
                            <input checked={(activeRoom.quiz.responses?.[identity] ?? quizChoice) === index} disabled={activeRoom.quiz.responses?.[identity] !== undefined} name="quiz" onChange={() => setQuizChoice(index)} type="radio" />
                            <span>{option.text}</span><small>From {option.source}{activeRoom.id === "sample-jam-101" ? " · sample" : ""}</small>
                          </label>
                        ))}
                      </fieldset>
                      {activeRoom.quiz.responses?.[identity] === undefined ? (
                        <button className="button button-primary quiz-submit" disabled={quizChoice === null} onClick={handleQuiz}>Check in</button>
                      ) : (
                        <p className="quiz-feedback" role="status">Thanks for checking in. This reflects a room reply, not a verified answer—compare it with your notes.</p>
                      )}
                    </>
                  ) : (
                    <div className="quiet-empty"><span aria-hidden="true">✳</span><p>A check-in appears after two room replies. There isn’t enough content for a meaningful check-in yet.</p></div>
                  )}
                </section>
              </div>

              <aside className="room-side-column">
                <section className="room-card-panel members-panel" aria-labelledby="members-title">
                  <p className="eyebrow">Learning side by side</p><h2 id="members-title">In this Jam <span>{activeRoom.members.length}</span></h2>
                  <ul className="member-list">{activeRoom.members.map((member, index) => <li key={`${member}-${index}`}><span className={`avatar member-avatar member-color-${index % 4}`}>{member.slice(0, 1).toUpperCase()}</span><span>{member}{index === 0 && <small>Room host</small>}</span>{member === name && <span className="you-pill">You</span>}</li>)}</ul>
                </section>

                <section className="room-card-panel recap-panel" aria-labelledby="recap-title">
                  <p className="eyebrow">Take the good bits with you</p><h2 id="recap-title">A little recap</h2>
                  <p className="recap-summary">{learning?.recap || `No recap yet. Add a doubt about ${activeRoom.topic} to start one.`}</p>
                  {learning?.flashcards.length ? <div className="flashcards">
                    {learning.flashcards.slice(0, 4).map((card, index) => <button aria-expanded={revealedCards.includes(index)} className={`flashcard ${revealedCards.includes(index) ? "flashcard-open" : ""}`} key={`${card.front}-${index}`} onClick={() => setRevealedCards((cards) => cards.includes(index) ? cards.filter((item) => item !== index) : [...cards, index])}>
                      <span className="flashcard-label">{revealedCards.includes(index) ? "A useful reminder" : `Flashcard ${index + 1} · tap to flip`}</span><strong>{revealedCards.includes(index) ? card.back : card.front}</strong>
                    </button>)}
                  </div> : <div className="quiet-empty"><span aria-hidden="true">✳</span><p>Flashcards will come from actual questions and replies in this room.</p></div>}
                  <div className="weak-topics"><strong>Questions to revisit</strong>{learning?.weakTopics.length ? learning.weakTopics.map((topic, index) => <span key={`${topic}-${index}`}>{topic}</span>) : <span>No weak topics inferred yet. Nothing has been asked in this room.</span>}</div>
                  {activeRoom.id !== "sample-jam-101" && <button className="text-button danger-button room-exit" onClick={() => void handleLeaveOrDelete()}>{activeRoom.ownerIdentity === identity ? "Delete this Jam" : "Leave this Jam"}</button>}
                </section>
              </aside>
            </div>
          </section>
        )}

        {screen === "room" && !activeRoom && (
          <section className="empty-state"><div><h2>This Jam isn’t on this device.</h2><p>Try joining with the invite link again.</p></div><button className="button button-primary" onClick={() => openJoin()}>Join a Jam</button></section>
        )}
      </main>
      <footer className="site-footer demo-footer"><p>Blade Orion Jam AI</p><span>Early pilot · Learning starts with a question.</span></footer>
    </>
  );
}
