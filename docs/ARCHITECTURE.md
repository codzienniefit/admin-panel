# Architecture

How the panel is built today, 2026-11-11, after Phases 0 to 7. [PLAN.md](PLAN.md) says what is
intended; this says what exists. Where they differ, this document is right about the code.

Related: [CODE-GUIDELINES.md](CODE-GUIDELINES.md), [DEFINITION-OF-DONE.md](DEFINITION-OF-DONE.md),
[SECURITY.md](SECURITY.md), [RISKS.md](RISKS.md).

## 1. In one paragraph

A single-page React app, served as static files by Cloudflare. Every entity (challenge, workout,
planning document, message, badge, media file) exists once in the browser, in a TanStack DB
collection. Screens read from the
collections with live queries and write by describing a change. One module, the saver, turns every
change into a save that is merged onto the latest server version. The server is behind one
interface, `ApiClient`. Today its only implementation is a mock that runs in the browser and makes
no network requests.

## 2. Parts

```
routes/        one file per address; reads params and search, renders a feature
features/      screens, one folder per area
ui/            shared components, no knowledge of entities
domain/        pure rules and transformations, with tests
data/
  schemas/     Zod schemas; the source of every entity type
  api/         ApiClient interface, errors, the mock
  collections/ one collection per entity, the saver
auth/          AuthProvider interface, the mock provider
lib/           the small store for state that is not server data
worker/        Cloudflare Worker: sign-in, /api/* to the backend, the panel's files only after sign-in
```

**Allowed imports** go one way:

| From | May import |
|---|---|
| `routes` | `features`, `data`, `auth`, `ui` |
| `features` | other `features` (sparingly), `data`, `domain`, `auth`, `ui`, `lib` |
| `ui` | `ui`, `lib`, text and date helpers from `domain`, **types** from `data` |
| `data` | `data`, `domain`, `lib` |
| `domain` | `domain`; types, error shapes and blank-object helpers from `data/schemas` and `data/api/errors` |
| `auth` | `auth`, `lib`, `data/environment` |
| `lib` | nothing of ours |

`domain` never imports React, the collections or the API client. That is what keeps it testable in
milliseconds. `ui` never reads a collection: a shared component gets its data as props.

Two known exceptions, both small: `ui/EnvironmentSelect.tsx` reads `data/environment` directly, and
`data/environment.ts` imports the `Tone` type from `ui`. These rules are kept by review, not by a
tool (see [RISKS.md](RISKS.md)).

## 3. Stack

| Concern | Choice |
|---|---|
| Build and hosting | Vite 8, Cloudflare Workers static assets, deploy on push |
| UI | React 19 with the React Compiler, Tailwind 4 tokens, Base UI primitives |
| Routing | TanStack Router, file routes, code split per route |
| Server data | TanStack DB collections on TanStack Query |
| Forms | React Hook Form, validated by the shared rule functions |
| Validation | Zod 4 at the boundary |
| Language | TypeScript 7, strict |
| Lint and format | Biome 2 |
| Drag and drop | dnd-kit |
| Calendar in date fields | react-day-picker, wrapped once in `ui/DateField.tsx` |
| Bold and links in content text | Tiptap, wrapped once in `features/content/RichTextEditor.tsx`; loaded only on screens with a content editor |
| Tests | Vitest 5 for logic, Playwright for the browser ([TESTING.md](TESTING.md)) |

Why these: [STACK-OPTIONS.md](STACK-OPTIONS.md).

## 4. How data flows

```
        read                                   write
screen ──────► useLiveQuery(collection)        screen ──► collection.update(id, draft => …)
                     ▲                                          │ optimistic, shown at once
                     │                                          ▼
              collection (one copy)  ◄──── confirmed ────  saver
                     ▲                                          │ rebase(base, mine, latest)
                     │ list()                                   ▼
                  ApiClient  ◄──────────────────────────  ApiClient.save(etag)
```

1. **Read.** A screen subscribes with `useLiveQuery`. It never copies an entity into `useState`.
   When the collection changes, every screen showing that entity updates.
2. **Write.** A screen calls `collection.update(id, draft => { … })`. The change shows at once.
3. **Save.** The saver (`data/collections/saver.ts`) does not send the screen's object. It takes the
   latest version known from the server and lays only this user's changes on top
   (`domain/rebase.ts`, a three-way merge). Then it saves with the version's etag.
4. **Outcome.**
   - Saved: the collection takes the server's answer.
   - Someone else changed a different field: both changes are kept; the screen is told it merged.
   - Someone else changed the same field: the save stops. The user's edits are **held**, not lost,
     and `HeldEditsNotice` offers "mine" or "theirs".
   - Network or server failure: the edits are held, with retry.
   - Validation failure: returned to the screen as a list of `{ path, message }`; nothing is held.

**Forms** (workout editor, challenge Treść tab) hold what is being typed in React Hook Form and
write to the collection only on save. They send only the fields that differ, so a form open for an
hour does not overwrite a colleague's change to another field.

**One helper for explicit saves.** `features/saving/applyChange.ts` is the path every screen takes
when a save is a deliberate click: it copies the entity, applies the change, runs the entity's rule
function, saves only the fields that differ, and returns "saved" or the list of problems.
Challenges, planning documents, settings, messages and badges all go through it.

**The planner** (`features/planner/`) edits two documents of one challenge: the schedule (part of
the challenge) and the planning document (notes, colours, scratchpad). Every edit is a small
reversible operation (`domain/schedule.ts`, `domain/plannerOps.ts`); one user action is a list of
them, applied together and undone together. Undo and redo are inverse operations, not snapshots.

How a planner edit is saved depends on who can see it:

| What changed | Saved |
|---|---|
| Planning data (never public) | paced mutation, 1.2 s after the last change |
| Schedule of a draft | the same |
| Schedule of a published or hidden challenge | staged in an open transaction; committed by "Zapisz zmiany" after a confirmation, rolled back by "Odrzuć zmiany" |

**Collections are built one way.** `data/collections/versioned.ts` makes the collection, its saver
and its change target for any entity that is saved with an etag.

## 5. Fields the panel does not know

The old panel sent back whole objects built from its own form, so any field added to the backend
later was wiped on the next save. Three things prevent that here:

- Every schema is a `z.looseObject`, at every level, so unknown fields survive parsing.
- A save is "latest server version plus my changes", so unknown fields travel back untouched.
- The mock adds a field named `x_addedByNewerBackend` to every object at every level, and tests
  assert it survives each kind of save.

Backend scope B2.10 ("an omitted field means keep") is the second line of defence, on the server.

## 6. Rules: one function per entity

`workoutIssues`, `challengeIssues`, `contentIssues`, `messageIssues`, `badgeIssues`,
`planningIssues`, `plannerSettingsIssues` and `planSectionsIssues` in `domain/` return a list of `{ path, message }`. The same function is called by:

- the form, to put messages next to fields;
- the status actions, to refuse publishing with reasons;
- the mock server, to answer like the real one will.

So the panel and its test server cannot disagree. The real backend stays the authority: whatever it
refuses arrives in the same shape and is shown the same way.

Statuses are `draft`, `published`, `hidden`, `deleted`. A draft needs only a name; `published` and
`hidden` need complete content.

## 7. The server boundary

`data/api/types.ts` defines `ApiClient`: config, challenges, workouts, media, badges, planning,
settings, messages, users, offers, plan sections. Errors are
`ApiError` with a `kind`: validation, conflict, unauthorized, forbidden, notFound, network, server.

`data/environment.ts` picks the implementation at start-up from the environment selector:

| Environment | ApiClient | AuthProvider | State |
|---|---|---|---|
| Test | mock, in the browser | mock, two made-up people | available |
| Produkcja | HTTP (`data/api/http/`), through the Worker | the app's Firebase accounts, through the Worker (`auth/server.ts`) | built, selectable; not live until the keys are set ([SIGN-IN-SETUP.md](SIGN-IN-SETUP.md)); read-only |

The HTTP client is one file per area, each with three parts: a lenient schema of what the backend
sends, the mapping both ways as pure functions, and the calls. `data/api/capabilities.ts` says what
an environment's backend can do and what may be written to it; the client checks it before every
call, so something that is off costs no request. Every call and every gap is listed in
[PRODUCTION-API.md](PRODUCTION-API.md).

The mock (`data/api/mock/`) is a small core (`kernel.ts`: clock, latency, forced failure and
conflict, etags, persistence) with one module per area on top of it. It implements the **target**
contract, including statuses, etags and
conflicts the real backend does not have yet. It can be told to be slow, to fail the next save, or
to make the next save meet someone else's change (account menu → "Dane testowe…"). Its data is
generated from a fixed seed and kept in `localStorage`.

Nothing outside `data/api/` knows which implementation is running.

**Users are the exception to "one collection per entity".** They are personal data, so there is no
collection of all users. A search and the accounts that were opened live in the query cache
(`data/collections/users.ts`): in memory only, dropped a few minutes after the screen is left.

**Sending a message is not a save.** It is its own request, tied to the version on screen by its
etag and never merged or retried (`data/collections/messages.ts`, `features/messages/messageActions.ts`).

## 8. Sign-in

`auth/types.ts` defines `AuthProvider`: a session that is `loading`, `signedOut`, `forbidden` or
`admin`, plus sign-in methods, sign-out and a token per request.

The pathless route `routes/_app.tsx` guards every screen: no session redirects to `/login` with the
address to return to; a signed-in person without the admin claim sees `/forbidden`. The return
address is checked by `auth/redirect.ts` so it can only point inside the panel.

This guard is for the user's convenience. Access is enforced by the Worker's session and by the
backend, on every request (see [SECURITY.md](SECURITY.md)).

In Produkcja the page holds no token. The Worker takes the person to Google, hands the result to
the backend, and keeps the session the backend creates in one cookie the page cannot read. The
backend decides who is an admin (its own list) and checks the session and the Worker's signature
on every call. `auth/server.ts` only asks the Worker who is signed in.
[SECURITY.md §5a](SECURITY.md) has the properties, [AUTH-HARDENING.md](AUTH-HARDENING.md) the
rules and reasons.

## 9. Addresses

Everything that can be looked at has an address that can be sent to a colleague.

| Address | Screen |
|---|---|
| `/challenges?q=&status=&kind=&sort=&view=` | challenge list, filters in the address |
| `/challenges/new` | new challenge |
| `/challenges/$challengeId` | challenge, Podgląd tab |
| `/challenges/$challengeId/content` | challenge, Treść tab |
| `/challenges/$challengeId/requirements` | challenge, Wymagania tab |
| `/challenges/$challengeId/plan/$pathId?week=` | the planner for one variant |
| `/challenges/calendar?view=&y=&m=` | challenge calendar, month or year |
| `/sections`, `/sections/new`, `/sections/$sectionId` | rows of the app's plans screen; editor over the list |
| `/settings/plan-types`, `/training-types`, `/folders` | planner settings |
| `/workouts?…`, `/workouts/$workoutId`, `/workouts/new` | workout list; editor over the list |
| `/media` | media library |
| `/messages?…`, `/messages/new`, `/messages/$messageId` | messages |
| `/badges?…`, `/badges/new`, `/badges/$badgeId` | badges |
| `/users?q=`, `/users/$uid?tab=` | user lookup |
| `/design` | every shared component in every state |
| `/login`, `/forbidden` | sign-in and "no access" |

Search parameters are validated with Zod; an unknown value is dropped, not an error.

## 10. State that is not server data

| State | Where |
|---|---|
| Entities | collections, nowhere else |
| Filters, tabs, the open item | the address |
| What is being typed in a form | React Hook Form |
| Dialog open, hover, selection | `useState` in the component |
| Toasts, the confirm dialog, save status, held edits, mock controls | small stores (`lib/store.ts`), read with `useStore` |
| Planner: undo and redo, staged schedules, the copied workout | stores in `features/planner/plannerSession.ts` |
| Environment, demo user, sample data, recently opened plans | `localStorage` |

There is no global app store and no context for data.

## 11. Design system

Tokens (colours, radii, shadows) are Tailwind `@theme` values in `styles/app.css`, taken from
Patryk's app. Ten tones are applied with `data-tone` and three CSS variables. `ui/enums.ts` is the
only place that decides the label and tone of a status, training type, level or preparation status,
so the same thing has the same colour everywhere. Training-type colours and emoji come from the
planner's settings and are applied when the panel loads; changing them reloads the panel.

A second, separate palette of twelve colours (`domain/palette.ts`) is what people pick for a
challenge on the calendar, a day and a workout card. It comes from Patryk's app. `/design` shows every component; visual changes are checked there
first.

## 11a. Shared screen pieces

Screens are assembled from the same parts, listed with their jobs in
[CODE-GUIDELINES.md §6](CODE-GUIDELINES.md): a list frame (`ListPage`), editor parts
(`EditorParts`), problems next to fields or in a notice (`formIssues`), tabs, facts, the segmented
switch, the popover. Two hooks belong with them: `useUnsavedGuard` (asks before unsaved input is
lost by leaving) and `useDragSensors` (how a drag starts). `ui/tasks.ts` keeps `try` out of
components, because the React Compiler does not compile a component that contains one.

## 12. Errors and loading

- Loading is one spinner in the middle of the page, in the logo's colours, fading in and out
  (`ui/Loading.tsx`); it appears after a short delay so fast loads do not flash. No placeholder
  blocks.
- A screen reads a list with `useRows(collection)` and says that it did not load with
  `useLoadFailed("Nie udało się wczytać …", collection)` (`features/loading/`). A collection whose
  first load failed reports itself ready and empty and never recovers by itself, so a list read
  any other way would show "nothing here yet". Trying again (the notice's button, "Odśwież")
  restarts the collection in place: a form open at the time keeps what was typed. An editor opens
  its form only once its list is there, because what it creates is added to that list.
- What a route needs before it renders (sign-in, the configuration), and a screen that breaks, show
  `RouteError`: a plain message, with the technical detail in small type. It is the router's default
  error component, so no raw error reaches the screen. Its button loads again, too.
- A failed save never loses input (section 4).

## 13. The Worker

Static files are served by Cloudflare, with `index.html` as the fallback for client-side routes and
`public/_headers` for the security headers. Every request reaches the Worker first (`wrangler.json`,
`run_worker_first: true`; the static files are its `ASSETS` binding):

| Address | File | Does |
|---|---|---|
| `/auth/*` | `worker/auth.ts`, `backend.ts`, `firebase.ts` | sign-in, the session cookies and the pass, sign-out |
| `/api/*` | `worker/proxy.ts` | forwards to the backend for a signed-in admin: one host, a fixed list of endpoints and headers |
| everything else | `worker/gate.ts`, `loginPage.ts` | the panel's files with a pass; without one the Worker's own sign-in page or 404; the icons and `robots.txt` for anyone |

What each mode of access can download, and the rules for changing it:
[ACCESS-MODES.md](ACCESS-MODES.md). Until sign-in is configured the files are served to anyone, as
before (local development, the UI tests).

Its settings (`worker/env.ts`) are Cloudflare secrets; with none set it signs nobody in and forwards
nothing. Handlers take their `fetch`, clock and random bytes as arguments, so the tests call them
directly with fakes.

## 14. Not built yet

| Thing | When |
|---|---|
| Hiding in Produkcja what its backend cannot do yet (today such actions answer with a refusal) | with each live slice, [ROADMAP.md](ROADMAP.md) |
| AI descriptions, YouTube lookups, import of Patryk's local plans | stage 2, last slices |
| Recording status and format on workouts, admins page | need the backend first |
| Continuous integration | not set up; see [RISKS.md](RISKS.md). Browser tests exist: [TESTING.md](TESTING.md) |
