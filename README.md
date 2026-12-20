# Blade Orion Jam AI

**Bring one doubt. Leave with a clearer topic — and a session your classmates can continue.**

Blade Orion Jam AI is an early-stage project exploring low-bandwidth, collaborative AI study rooms for students. Instead of studying alone with scattered chats, notes, and videos, a small group joins one focused "Jam" around a topic, shares doubts, gets grounded explanations, checks understanding together, and leaves with a shared recap.

> **Project status:** Early pilot prototype. The app includes a working browser-only demo for creating and joining Jams, sharing expiring invites, and trying the room study activities. Demo data is stored only in the current browser profile; it is not synced between devices or backed by Supabase.

## The problem

Many students — especially those with limited money, patchy internet, or high exam pressure — get stuck on a single concept and have no affordable, trusted way to get unstuck quickly. Generic AI answers can be wrong or disconnected from their syllabus, and group chats bury useful explanations within hours.

## How a Jam is meant to work

1. A student creates a Jam for one topic and shares a single invite link.
2. Classmates join from their phones — designed to work on low bandwidth.
3. Anyone posts a doubt (text first; photo later).
4. Jam AI explains step by step, grounded in the group's own notes/syllabus material where available, and says when it is unsure.
5. Peers add answers and vote on what actually helped.
6. The Jam ends with a recap, flashcards, and a weak-topic list the group can revisit.

## Planned MVP

- Create and join study rooms with invite links
- Text doubt posting with peer answers and voting
- Grounded AI explanations with sources and uncertainty labels
- One-question understanding checks inside a Jam
- Automatic recap and weak-topic tracking
- Offline-friendly drafts and a low-bandwidth mode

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
Client-side rate limits make the demo safer to explore but are not a substitute
for server-side enforcement in a deployed multi-user service.

### Supabase study-room schema

The versioned migration in `supabase/migrations` defines profiles, rooms, room
members, doubts, answers, and recaps. Room content is readable only by the room
owner and invited members. Only the owner can add or remove members, and room
ownership cannot be transferred. Members can create and manage their own
doubts, answers, and recaps while they remain in the room.

To apply the migration to a local Supabase instance, install the
[Supabase CLI](https://supabase.com/docs/guides/cli), run `supabase start`, and
then `supabase db reset` from the repository root. Copy `.env.example` to
`.env.local` and replace its placeholders with the local Supabase URL and
publishable/anon key printed by `supabase status`. Never commit real credentials.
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
- AI answers should show their sources and uncertainty — never present guesses as facts.
- No selling student data, no dark patterns, no spam invites.
- Designed for accessibility and low-end phones from day one.

## Contributing

This project is just getting started. The best way to help right now is to read the open issues, suggest improvements, or share feedback from real student experience. Please keep contributions focused and respectful.

## License

License to be decided before any public release. All rights reserved for now.
