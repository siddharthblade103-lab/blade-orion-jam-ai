# Blade Orion Jam AI

**Bring one doubt. Leave with a clearer topic — and a session your classmates can continue.**

Blade Orion Jam AI is an early pilot for focused student study rooms. A Jam lets a group collect questions, peer replies, and a recap around one topic. AI study guides are optional and always labelled uncertain; room replies are not verified references.

> **Project status:** Early pilot prototype. Without Supabase configuration, the app uses local Demo mode: data stays in this browser profile and custom invites cannot be shared across devices. With Supabase configured, signed-in anonymous sessions can create shared rooms and join through expiring invite links.

## The problem

Many students — especially those with limited money, patchy internet, or high exam pressure — get stuck on a single concept and have no affordable, trusted way to get unstuck quickly. Generic AI answers can be wrong or disconnected from their syllabus, and group chats bury useful explanations within hours.

## How a Jam is meant to work

1. A student creates a Jam for one topic and shares a single invite link.
2. Classmates join from their phones — designed to work on low bandwidth.
3. Anyone posts a doubt (text first; photo later).
4. An optional AI study guide offers cautious steps. It is not grounded in uploaded notes and must be checked against class materials.
5. Peers add answers and vote on what actually helped.
6. The Jam ends with a recap, flashcards, and a weak-topic list the group can revisit.

## Current prototype

- Create and join rooms with expiring, revocable invite links
- Text doubts, peer replies, and toggleable helpful votes
- Optional OpenAI-compatible AI study-guide endpoint; uncertain demo fallback
- Room-derived check-in, flashcards, and question recap
- Local Demo mode when no Supabase environment is configured

The prototype does not upload study materials, verify peer or AI answers, sync
Demo mode across devices, or provide offline drafts. In Demo mode, room controls
and rate limits are local conveniences and not a security boundary.

## Planned stack

- **Frontend:** Next.js, TypeScript, Tailwind CSS (installable PWA)
- **Backend:** Supabase — Postgres, Auth, Storage, Realtime, row-level security
- **AI:** Retrieval over uploaded study material (pgvector) with a provider-agnostic LLM layer, caching, and rate limits
- **Hosting:** Free/low-cost tiers first (e.g. Vercel + Supabase) for an invite-only pilot

## Local development

Requires Node.js 20.9 or newer and npm.

```bash
npm ci
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to view the app. Before
submitting changes, run `npm run lint`, `npm run typecheck`, and `npm test`.

The app runs in **Demo mode** when opened, so room creation and study activities
work without Supabase credentials. Create a Jam to generate an invite, or join
the sample room with `JAM101`. Invites can be configured to expire after 1 hour,
6 hours, 24 hours, 3 days, or 7 days, and room owners can revoke them. Demo
profiles, rooms, and activity are saved in that browser's local storage; a
custom invite only works in a browser profile that has the same local demo data.
The interface warns before copying a local-only invite. Client-side limits and
local membership are not a security boundary.

### Deploying shared rooms with Supabase

1. Create a Supabase project. In **Authentication → Sign In / Providers**, enable
   **Anonymous Sign-Ins**. Each browser receives a separate anonymous account;
   classmates can join the same room using its invite code.
2. Link this repository to the project and apply the migrations:

   ```bash
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   ```

3. Set these environment variables for local development in `.env.local` and
   for both Preview and Production in Vercel **Project Settings → Environment
   Variables**:

   ```text
   NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_PUBLISHABLE_OR_ANON_KEY
   ```

   The publishable/anon key is intended for browser use; access is governed by
   authenticated sessions and the included row-level security policies. Do not
   put a Supabase `service_role` key in the app.
4. Redeploy after setting variables and applying migrations. A fresh deployment
   without both Supabase variables continues to use Demo mode. If anonymous
   sign-in is disabled or migrations are missing, the app reports the problem
   and clearly falls back to local Demo mode.

### Optional AI study guides

The `/api/ai/explain` route uses an OpenAI-compatible Chat Completions endpoint
only when all three **server-only** environment variables are set:

```text
AI_BASE_URL=https://YOUR_PROVIDER_HOST/v1
AI_API_KEY=YOUR_PROVIDER_KEY
AI_MODEL=YOUR_PROVIDER_MODEL
```

Set them in local `.env.local` or as Vercel Environment Variables, then redeploy.
Never prefix them with `NEXT_PUBLIC_`. The route enforces request-size and
per-process IP rate limits, validates inputs, requires HTTPS in production, and
uses a timeout. It has no authenticated billing boundary or distributed rate
limiter; configure provider spending limits and deployment-level rate limiting
before enabling a paid provider publicly. AI output is unverified and does not
come with citations; source chips refer only to actual room replies.

### Supabase study-room schema

The versioned migration in `supabase/migrations` defines profiles, rooms, room
members, doubts, answers, recaps, expiring invites, helpful votes, and quiz
responses. Room content is readable only by the room owner and invited members.
Only the owner can create/revoke invites or delete the room; members can leave
and manage their own answers. Room ownership cannot be transferred.

To apply migrations to a local Supabase instance, install the
[Supabase CLI](https://supabase.com/docs/guides/cli), run `supabase start`, and
then `supabase db reset` from the repository root. Copy `.env.example` to
`.env.local` and set the local Supabase URL and publishable/anon key printed by
`supabase status`. Never commit real credentials.
The database types are in `src/lib/database.types.ts`. Run
`npm run test:security` to check the access-policy contract without a Supabase
instance or credentials.

## Roadmap

- [ ] Validate with student interviews and one pilot cohort/subject
- [ ] App shell, auth, and room data model with access rules
- [x] Browser demo for create/join Jams with expiring, revocable invite links
- [ ] Grounded AI doubt endpoint with safety guardrails
- [ ] Recap generation and weak-topic list
- [ ] Pilot feedback round, then decide on public launch

## Privacy and safety principles

- Student data is private by default; rooms are invite-only.
- AI study guides should state uncertainty and only surface sources that are actually present in the room.
- No selling student data, no dark patterns, no spam invites.
- Designed for accessibility and low-end phones from day one.

## Contributing

This project is just getting started. The best way to help right now is to read the open issues, suggest improvements, or share feedback from real student experience. Please keep contributions focused and respectful.

## License

License to be decided before any public release. All rights reserved for now.
