# Modig Final Inspection

The repository of **Modig Production**, the name the app shows: it began as the final inspection
tool and the repository kept that name. A small web app for Modig Machine Tool that holds what a
machine is built and checked against: the assembly instructions of each machine model, signed off
step by step on each machine, the quality checks along the build, and the final inspection before
delivery, which replaces the Excel workbook. Admins keep one machine template per machine model,
holding its documents; inspectors do the checks on each machine, print a blank checklist for the
walk-round, transcribe the results, and finalise a printable report. Every deviation goes into a
central table for KPIs. It runs on Azure Static Web Apps (Free) with managed Functions, Blob
Storage and Table Storage: no database, about 1 SEK a month.

## Status: all 6 phases built (insights was the last)

Working now:

- **Sign-in and access control.** Microsoft Entra ID sign-in through Static Web Apps. Admins
  manage who may use the app in Settings → Users & access (name, email, role); people invited
  earlier through Static Web Apps roles keep their access. A signed-in user who is neither on the
  list nor invited sees a "You don't have access yet" page. The API checks the role on every
  request.
- **App shell.** A sidebar with _Machines_ first, then its groups: _Assembly_ (Instructions),
  _Checks_ (Quality checks, Inspections, and one Deviations for both, with a tab for each),
  _Setup_ (Templates, where they are set up), for contributors and admins _Review_ (Change
  requests, Publish requests, Compare) and, for admins, _Admin_ (Insights and Settings); a drawer
  on tablets. The app opens on the machines. Settings manages users and access, and admins edit the machine models, the
  Responsible and deviation category lists, the default location and the company name and logo
  there (see [Settings](#settings)).
- **Templates (phase 2).** The template list; a new template for a machine model that has none;
  the template editor, a list of the checkpoints edited in place (sections and rows, each row's
  guide pictures in its line, drag and drop, automatic 1.a numbering, cover photo); autosave of the draft with conflict
  detection; publishing immutable revisions with a change note; the revision history; and
  read-only views of any published revision. Inspectors see the latest published
  revision of each template, read-only. See [Editing templates](#editing-templates).
- **Inspections (phase 3).** The inspection list with search and filters; a new inspection from a
  model's latest published checklist, which it keeps as a frozen copy (started on a machine since
  machines came, see [Machines](#machines)); the front page; the
  checklist, filled in from the keyboard; the live Deviation Summary with extra deviations;
  autosave with conflict detection; Finalise, which locks it, and Reopen for admins. Every
  deviation is mirrored into the `deviations` table for the KPIs. See
  [Inspections](#inspections).
- **Deviation photos (phase 4).** Up to two photos per deviation (four on an extra finding), added
  from a file, the camera,
  the clipboard or by drag and drop, and marked up in the app with arrows, boxes, ellipses, text
  and freehand lines. See [Deviation photos](#deviation-photos).
- **Printing (phase 4).** The blank checklist for the walk-round, the report with a card per
  deviation and its photos (2 or 4 cards to a page), and a preview of any template, on A4 from
  Chrome or Edge's print dialog ("Save as PDF"). Tests print real PDFs and measure them. See
  [Printing](#printing).
- **Guides (phase 5).** A checklist row can have a guide: what the checkpoint should and
  shouldn't look like, as a short description and up to six reference images marked Good, Bad
  or Info, drawn on in the same editor as deviation photos. Contributors and admins write them in
  the template editor; inspectors open them from the row, as they were when the inspection was created. See
  [Guides](#guides).
- **Reference images and Word (phase 5).** Printouts can add an appendix with every guide's
  images, two to a row, and every printout can be exported as an editable Word file. See
  [Reference images](#reference-images-appendix) and [Word export](#word-export).
- **API.** `/api/me`, the template and inspection endpoints, settings (read and save), the people
  list and photo upload/download URLs (see [API](#api)), with role checks, JSON errors and ETag
  concurrency on every save.
- **Seed.** The RigiMill MG checklist (6 sections, 90 checkpoints) and the six machine models are
  imported from `seed/Final_Inspection_rev_2.xlsm` into storage.
- **Local dev, infrastructure and CI/CD.** One `npm run dev`, a Bicep file, and a GitHub Actions
  workflow that checks every pull request and deploys `main`.

- **Insights (phase 6).** The admins' KPI dashboard: inspections, deviations, deviations per
  machine and the first-pass rate; the top 10 recurring checkpoints; deviations per month, by
  severity, per section, per model, by responsible and by category; filtered by period, model and
  in-progress, and exported as CSV for Excel or Power BI. See [Insights](#insights).

Added after the six phases:

- **Editable settings and pick lists.** Admins edit the machine models, the Responsible and
  deviation category lists, the default location and the company name and logo. Every deviation
  picks its Responsible and an optional category from those lists. See [Settings](#settings).
- **Users and names.** Admins add, change and remove the people who may use the app in Settings,
  and the app shows them by name. See [Auth model and roles](#auth-model-and-roles).
- **Templates.** Delete a template, export and import it as JSON, see the list as cards, and add
  a new machine model together with its template. See [Editing templates](#editing-templates).
- **Dark and light theme**, following the device's setting unless you pick one. See
  [Light and dark theme](#light-and-dark-theme).
- **Quick report preview.** **Preview** on an inspection shows the printout at once, unsaved
  edits included. See [Printing](#printing).
- **Quality checks (set-up).** In-process checks along a machine's build, such as "Quality
  check – Pre start up", several per machine, kept in the machine's template under a tab of their own.
  Contributors and admins write them as rows with pictures of how it should and should not look;
  an admin publishes them in revisions, and they are exported and imported as JSON. See [Quality checks](#quality-checks).
- **Quality checks (doing them).** Inspectors and admins start a quality check on a machine from
  _Quality checks_ in the sidebar, numbered QC-2026-0001, and fill it in on a tablet or a PC: each
  row a card with its pictures and large OK / NOK / N/A buttons, then finalise it. Insights counts
  them apart from final inspections, with a report of their own. See
  [Doing a quality check](#doing-a-quality-check).
- **Deviation log.** One _Deviations_ in the sidebar, with a tab for quality checks, a tab for
  final inspections and a tab for spot checks: every deviation of that kind, by machine, open ones first, to be closed with what was done (and reopened),
  from the log or from the inspection's Deviations tab; a summary of what is open, closed and
  open for more than 30 days, filters and a CSV export. See [Deviation log](#deviation-log).
- **Spot checks.** An inspection made on the fly on a machine, without a checklist: **New spot
  check** on the machine's page, then findings, each a title, a description and up to four
  photos to draw on. Every finding is a deviation, followed up like any other, in a tab of its
  own in the deviation log. No step of the build: it changes no percentage. See
  [Spot checks](#spot-checks).
- **Machine ID.** The machine as the ERP (Monitor) knows it, "Magellan#1", on final inspections
  (where it was called the machine name) and now on quality checks too, which need it to start
  and to finalise.
- **Quality checks (printing).** **Preview** and **Print / Save PDF** on a quality check print its
  entire report or only its deviations, each with places to sign it off at the machine. See
  [Printing a quality check](#printing-a-quality-check).
- **Board sheet.** A final inspection and a quality check also print as an action list for the
  board at the machine: only what is still open, by responsible, with a box to tick and room to
  sign, and a QR code back to the photos. See [The board sheet](#the-board-sheet).
- **Machines.** Each machine being built ("Magellan#1" of the RigiMill MG) gets its own copies of
  the quality checks and final inspections ticked for it, as published when it is made; its checks
  are started from its page. Admins change a machine's copy for that machine only, and bring it up
  to a newer template revision with a three-way merge that keeps the machine's own changes and
  results. The machine's status at a glance ("In build · QC 3/5", "Ready for final inspection",
  "Done"), a Machine filter in Insights and the deviation log by machine. See
  [Machines](#machines).

- **Assembly instructions.** _Assembly → Instructions_ in the sidebar: how each machine model is
  built, as tasks of steps, each step with its pictures, instructions, department, estimated time,
  part numbers, bolt list and documents (links, or paths on the file server to copy). The page
  lists the machines as the Templates page does, as a list or as cards with their pictures, and a
  machine opens its instructions: a list, a row each, searched by name and by task. Contributors and admins write
  them in the template editor and admins publish them in revisions; everyone reads the latest one, with a
  search and a department filter. Exported and imported as JSON, several files at once, and made
  from the Excel assembly sheet with a script. See [Assembly instructions](#assembly-instructions).

- **Take a photo live.** Wherever pictures are added (a quality check's rows, guides, deviation
  photos, assembly steps) there is **Take photo** next to **Add photo**: the device's camera
  shows its picture in the app, one click takes it, and it opens in the same editor as a chosen
  file. The browser asks for the camera the first time; a tablet's back camera is used first, with
  **Other camera** to turn it round.

- **Assembly on a machine.** An assembly instruction is bound to a machine on the machine's page
  (**Add instruction**), and its steps are signed off there as the work is done: with initials,
  and the time and the signed-in account behind them. A task turns green when all its steps are
  signed, and the machine's page shows how far each instruction has come. See
  [Assembly on a machine](#assembly-on-a-machine).

- **Change requests.** Anyone reading an assembly instruction (in Read view or while signing on a
  machine) can flag a step as wrong: a small flag on the step opens a short form for what should
  change. A row of a quality check is flagged the same way while the check is being done (the flag
  on the row's card, or `F`): for a row that is itself wrong, unclear or out of date, not for
  what is wrong on the machine, which is a NOK. Contributors and admins find them under _Review → Change requests_,
  with the number open in the sidebar: each names the instruction or quality check, the step or
  row, the machine it was flagged on and, for a row, the check it was flagged in; it opens the
  step or row in the editor, and is marked fixed (with an optional note) or reopened; an admin
  can also delete it. A
  search box finds requests, open and fixed alike, by what was wrong, what was done, the step or
  row, the document, machine, check number, person or date.

- **Search.** One search over everything, from the top of the sidebar or with **Ctrl+K**. Empty,
  it offers what was last open on the device (**Continue where you left off**: the machine, the
  instruction and the task one was in, the check). Typing lists what matches at once, by kind in
  a fixed order: machines, assembly steps, assy and part numbers, drawings and documents (with
  **Copy path**), instructions, inspections and quality checks, templates. A hit leads to its
  exact place: a step opens on that step, an assy number opens the instruction on its steps.

- **Machine templates.** A template is what a machine model's documents are kept under, and
  nothing more: its name, its model and its picture, on a landing page (**Overview**) where
  nothing is required and nothing is published. Then a tab each, in the order of a build:
  **Assembly** (the model's assembly instructions), **Quality checks** and **Final inspections**.
  The three tabs look and work alike, and so do the documents under them: a template holds as
  many of each as its model needs, and each has its own editor, its own Publish, its own
  revisions and its own Delete. _Assembly → Instructions_ in the sidebar is
  where the published instructions are read, by everyone; **Edit** there takes a contributor or an admin to
  the template.

Deployed to Azure Static Web Apps (see [Deploy to Azure](#deploy-to-azure)); a push to `main` deploys.

## Prerequisites

- **Node 22** (see `.nvmrc`; `nvm use` picks it up).
- The first `npm install` downloads the Azure Functions Core Tools (about 1.3 GB unpacked), so it
  takes a while.
- For the end-to-end tests on a new machine, run `npx playwright install chromium` once.

## Quick start

```bash
npm install
npm run dev
```

Open <http://localhost:4280> and choose **Sign in with Microsoft**. Locally, the Static Web Apps
CLI shows its own mock sign-in form instead of Microsoft's:

- **Username**: any email address, e.g. `anna.andersson@modig.se`. Unless that email is on the
  people list in Settings, the app derives the display name from it.
- **User's roles**: add `admin`, `contributor` or `inspector` on a line of its own, below the
  existing roles.
- Leave the other fields as they are and choose **Login**.

Sign in without any of them to see the no-access page. An admin can then add that email in
Settings → Users & access, and "Check again" lets them in, no role needed in the emulator. Stop
everything with Ctrl+C.

The mock form loads jQuery and Bootstrap from a CDN (`ajax.aspnetcdn.com`). If it does nothing
(offline, or the CDN is blocked), sign in from the browser console on <http://localhost:4280>
instead and reload. The cookie is all the form sets:

```js
document.cookie = `StaticWebAppsAuthCookie=${btoa(
  JSON.stringify({
    identityProvider: 'aad',
    userId: 'local-anna',
    userDetails: 'anna.andersson@modig.se',
    userRoles: ['anonymous', 'authenticated', 'admin'],
    claims: [],
  }),
)}; path=/`;
```

### What `npm run dev` starts

| Prefix          | What                                                                                  | Port         |
| --------------- | ------------------------------------------------------------------------------------- | ------------ |
| `blob`, `table` | Azurite storage emulator, data kept in `.azurite/`                                    | 10000, 10002 |
| `seed`          | The idempotent seed, once Azurite is up (then exits with code 0)                      |              |
| `api-build`     | esbuild in watch mode: `api/src` → `api/dist/index.cjs`                               |              |
| `api`           | Functions host, restarted by nodemon whenever the bundle changes                      | 7071         |
| `app`           | Vite dev server with hot reload                                                       | 5173         |
| `swa`           | Static Web Apps CLI: the URL you open. Auth, roles and routes, proxying 5173 and 7071 | **4280**     |

Before it starts, `predev` creates `api/local.settings.json` from
`api/local.settings.example.json` if it is missing. The `swa` line runs
`scripts/swa-start.mjs`, which starts the SWA CLI with only the environment variables it needs:
the CLI copies its whole environment for every request it proxies, which made a page load take
seconds in a crowded shell. If any process fails (for example because a
port is already taken), everything stops, so you never work against half a stack. The exception
is port 4280: if only that one is taken, the `swa` line asks whether to use another port and waits.
Stop with Ctrl+C and free the port.

Always use port 4280. Only the SWA CLI applies the sign-in and role rules: the Functions host on
7071 trusts any `x-ms-client-principal` header. In dev mode the CLI does not apply the
Content-Security-Policy, the security headers or `navigationFallback` (Vite serves the pages).
To check those, run the built app, each command in a terminal of its own:

```bash
npm run build
npm run dev:blob                  # Azurite, with the data in .azurite/ (run npm run seed once
npm run dev:table                 #   if it is new)
npm start -w @modig/api           # Functions host on 7071, running the built api/dist/index.cjs
node scripts/local-swa-config.mjs
npx swa start app/dist --swa-config-location .swa-local --api-devserver-url http://127.0.0.1:7071
```

The deployed Content-Security-Policy lets the browser load and upload photos only on
`https://*.blob.core.windows.net`; locally they are on Azurite at `http://127.0.0.1:10000`, so
the policy would block the cover photo. `scripts/local-swa-config.mjs` writes
`.swa-local/staticwebapp.config.json` (git-ignored): a copy of the built config that also allows
Azurite. `app/public` and `app/dist` keep the Azure-only policy, and that is what gets deployed.
Use port 4280 here too: Azurite accepts the browser's photo uploads only from the dev origins.

This `swa start` prints "Error reading workflow configuration": it expects a different layout in
the GitHub workflow file. The warning is harmless.

## Machines

A machine is one machine being built: its **Machine ID** (as in Monitor, "Magellan#1", unique),
its model and its serial number. It has its own copy of each quality check and of the final
inspection it gets, and its checks are started from it. _Machines_ is first in the sidebar, and
where the app opens.

- **The list** (`/machines`): Machine ID, serial number, model, **status**, quality checks
  finalised (with a bar), the final inspection and open deviations; searched by Machine ID, serial
  number or model and filtered by model and status (kept in the address). The status says where a
  machine is: _No checks yet_, _In build · QC 3/5_ (quality checks still to finalise), _Ready for
  final inspection_ (every quality check finalised), _Final inspection in progress_, _Finalised · 2
  open deviations_ and _Done_ (everything finalised and no deviation open).
- **The dashboard** (`/machines/dashboard`, the page's second tab, **List | Dashboard**): how
  far every machine has come. See [The machines' dashboard](#the-machines-dashboard).
- **New machine** (`/machines/new`, inspectors and admins): pick the model, type the Machine ID
  and serial number (both required; a Machine ID another machine has, in any case, is refused),
  and under **Checks** tick what it gets: a checkbox per published quality check of the model, in
  their order, and each of its published final inspections (one, for most models), all ticked to start with (**Select none / Select all**).
  Each ticked check is copied from its template's **latest published revision**; a draft's
  unpublished changes are not. **Create machine** opens its page.
- **The machine's page** (`/machines/{id}`): its status, model, serial number and who made it;
  **Edit** (its Machine ID and serial number; admins), **New spot check**, in each section its own
  add button, **Add quality check** and **Add final inspection** (a check of its model it doesn't
  have: not ticked when it was made, or published since, copied as published now) and, for
  admins, ⋯ **Link an inspection…** and **Delete machine** (only while none of its checks is
  started; its assembly instructions go with it, and the question says how many steps are signed
  on them). Then its **Quality checks** in the order they are done ("2 / 5 finalised") and its
  **Final inspection** (or **Final inspections**, on a machine of a model with several, each
  called by its name: "Final inspection – Start-up"), a card each: its state (_Not started_, _In progress_ with the rows filled,
  _Finalised_), number, deviations open and closed (a link to them), where its copy came from
  ("Based on Pre start up rev 3 · 2 rows added, 1 removed") and **Start** or **Open**. The next
  check to do has the blue Start. Admins also get each check's ⋯ (**Edit checklist**; **Remove
  from machine** for one not started; **Delete quality check** or **Delete final inspection** for
  one started or finalised, after asking: what was recorded on it goes too, and the section's
  add button can add it again as a new copy) and, when its template has a newer published revision,
  "Rev 4 available · this machine has rev 3" with **Update…**.
- **Start** gives the check its number (`QC-2026-0004`, `FI-2026-0042`) and fills in its front
  page from the machine: Machine ID, model and serial number, today's date, and you as Checked by
  (a final inspection: as a participant; location from the settings, the template's cover photo).
  Then it opens, and is filled in as any check. Starting the final inspection while quality checks
  are not finalised says so ("2 of 5 quality checks of Magellan#1 are not finalised: Frame,
  Covers") and starts anyway if asked. A check that is not started has no number and is in no
  list: its page shows what it will check, **Start** and, for admins, **Edit checklist**.
- **Machine ID and serial number belong to the machine.** A check's front page shows them as
  text ("From the machine. Change it there"); **Edit** on the machine changes them on every check
  that is not finalised (finalised ones keep what they were finalised with, for their history and
  printouts).
- **A machine's copy is its own.** Later template revisions never reach it unless an admin
  updates it. Admins edit it for that machine only: **Edit checklist** opens the template editor's
  document (rows and sections added, changed, moved and deleted, with the same keys, drag and drop,
  Undo and pictures) saved to the check as you type; **Done** goes back to it. Rows copied from the
  template keep their identity; new rows get new ones. Deleting a row that already has a result
  (a status, comment, responsible or photo) asks first, as its result goes with it. A finalised
  check is locked, its checklist too (reopen it first).
- **Update to the latest template** (admins): **Update…** shows first what it will do: "From the
  template: 3 rows added, 1 reworded, 1 removed", section by section; rows changed both here and in
  the template, with both versions and a choice (this machine's wording stays unless you take the
  template's); rows the template removed that this machine keeps (they have a result, or were
  changed here), with "Remove it from this machine too"; and what is not brought in (a row this
  machine removed that the template changed). **Update to rev 4** then merges: what the template
  added or changed since the machine's revision comes in, the rows the machine added stay, rows it
  removed stay removed, moves on either side are kept, and every result stays on its row. The
  machine's copy is then based on rev 4. Quality checks and the final inspection alike, started or
  not; a finalised one is reopened first.
- **The order of quality checks** is the model's, set by admins on its Quality checks tab (see
  [Quality checks](#quality-checks)).
- **Inspections done before machines existed** keep working as they were. On _Machines_, admins
  see how many belong to no machine and **Create machines from existing inspections**: one machine
  for each Machine ID (trimmed, ignoring case) and model among them, named and with the serial
  number of its newest inspection, each inspection linked to its machine (one in progress takes
  the machine's Machine ID and serial number; a finalised one keeps its front page). An inspection
  without a Machine ID, or with one a machine of another model has, stays as it is. It can be
  linked by hand: **Link to a machine…** in its ⋯ menu (and **Unlink from the machine**), or
  **Link an inspection…** on the machine's page (admins).

**How they are stored.** A machine is `machines/{id}.json` (`machineName` is its Machine ID,
`modelCode`, `serialNumber`, who made and changed it when), saved with ETags, its fields also in
the blob's metadata for the list. Its checks are inspections that name it (`machineRef`), made when
the machine is (or the check added) in the state `not_started`, without a number (`""`), with the
copy as their `templateSnapshot` and the revision it came from as `templateId` +
`templateRevision`, the base of the next update. Inspections stored before machines have no
`machineRef` and read as before. The order of a model's quality checks is
`config/quality-check-orders/{templateId}.json`.

### The machines' dashboard

The Machines page has two tabs: **List**, where machines are opened and made, and **Dashboard**
(`/machines/dashboard`), the overview of how far each machine has come. Everyone who can see
machines can see it. It is only to read: every part of it links to where the work is done.

- **One number per machine.** Its progress is everything done of everything there is to do on
  it: each **step signed** in its assembly instructions and each **row filled in** in its quality
  checks and its final inspection counts once (all rows of a finalised check; none of a check not
  started). A new machine is at 0 %, a machine with every step signed and every check finalised
  at 100 %. Deviations are no part of the number: they have their own column. Where Assembly is
  switched off in Settings, the number is the checklist rows alone and nothing about assembly is
  shown.
- **The bar's colour says how far**, as heat: **red** while less than a third is done, **amber**
  up to two thirds, **green** beyond. It says how far, not how late: a machine just started is
  red. The percent beside the bar has the same colour, and the legend under the list says what
  the colours mean.
- **The list.** A row per machine: Machine ID with model and serial number, its status (the same
  badge as in the list), the progress bar with its percent, **Assembly** (steps signed of all its
  instructions), a **mark per quality check** in the order they are done (a green tick when
  finalised, a ring while in progress, a dashed circle before) with "2/4" finalised, the same
  mark for the **final inspection**, its **open deviations** (red when there are any) and its
  **last activity** ("Today", "3 d ago": the latest step signed or change of a started check). A
  machine with work left that nobody has touched for a week has its last activity marked with an
  hourglass. On a narrower screen the assembly and last-activity columns go first; on a phone
  each machine is a card with its bar, status and open deviations.
- **Headline numbers** above the list, for the machines shown: machines in work, assembly signed
  (percent and steps), quality checks and final inspections finalised (and in progress; machines
  ready for their final inspection), and open deviations, red while there are any.
- **Search, filters and order** as the list has them (Machine ID or S/N, model, status), plus
  the order: **least done first** (to start with), most done first, Machine ID, or quiet the
  longest. All of it is kept in the address (`?q=&model=&stage=&sort=`), so a view can be
  bookmarked or sent.
- **Opening a machine.** A row opens the machine over nearly the whole window, the list still
  behind it (`?machine=` in the address, so an opened machine can be sent as a link too). At the
  top its name, status, last activity, the bar and four figures (assembly, quality checks, final
  inspection, deviations); under them three columns:
  - **Assembly instructions**: each instruction with its revision, its bar, tasks and steps done
    and who signed last, then **every task** with its own bar and "14/14" (a tick when done).
    The instruction's name opens it on the machine.
  - **Quality checks and final inspection**: a card per check in order with its state, number,
    rows ("9 of 14 rows filled · 1 NOK", with a bar while in progress) and open deviations. A
    started check's name opens it; one not started is started from the machine's page.
  - **Open deviations**: each with its inspection and number, severity, the checkpoint, the
    comment, who is responsible and how long it has been open; it opens the check's Deviations
    tab at that deviation. Under them, a link to the deviation log with everything of the
    machine, closed too.

  **Previous** and **Next** (or the ← and → keys) go through the machines in the list's order,
  with "4 of 9" beside them; **Machine page** opens the machine's own page; **Close**, `Esc`, a
  click beside it or the browser's Back returns to the list as it was.

- **Up to date.** The dashboard is fetched again every minute while it is open.

**How it is read.** `GET /api/machines?view=dashboard` gives every machine with its checks (from
the inspection list) and its assembly instructions with what is signed of each. It downloads no
documents: three blob listings and one table query, whatever the number of machines. For that,
each machine's assembly blobs carry a few numbers in their **metadata**: the copy
(`{machineId}/{id}.json`) its name, revision, tasks, steps and minutes; the sign-offs
(`{id}.signoffs.json`) the steps, tasks and minutes signed, the latest sign-off, and which
version of the copy they were counted against (an update to a newer revision changes which steps
count). They are written with every sign-off, undo and update. An instruction whose numbers are
missing (bound before the dashboard existed) or counted against an older copy is read in full
once, and its numbers are stored then. The tasks of an opened machine come from the machine's own
list (`GET /api/machines/{id}/assemblies`, with `taskProgress` and `lastSignedInitials`), the
deviations from the deviation logs.

### Spot checks

A **spot check** is an inspection made on the fly: someone walks past a machine, sees something
and records it, without a checklist. Anyone who can do checks can start one, as often as needed.

- **Starting one.** **New spot check** in the header of a machine's page (and beside the _Spot
  checks_ heading further down) makes it at once and opens it: it is in progress, numbered in a
  series of its own (`SC-2026-0007`, counting restarts every year like the others), on that
  machine, with today's date and whoever started it. Nothing has to be typed first.
- **The page** (`/spot-checks/:id`) has one optional line, **What was looked at** ("Cable routing
  behind the cabinet"), and the **findings**. **Add finding** adds a card: a **Title** (one line,
  what is wrong), a **Description** (as many lines as it takes: where, how it shows, what it
  needs), **Severity**, **Responsible** and **Category** from the same lists as a check's
  deviation, and up to **four photos**, taken with the camera, picked, dropped or pasted, and
  drawn on in the same editor as everywhere else (see [Deviation photos](#deviation-photos)).
  Findings are numbered D-01, D-02… Everything is saved as it is typed, with the same save
  status, conflict handling and leave warning as a check.
- **Every finding is a deviation.** It is in the deviations table from the first save, open until
  it is closed with what was done, from the card's own follow-up bar or from the deviation log.
  The log has a third tab for them, **Spot checks** (`/deviations/spot`), by machine, with the
  IDs written "SC-2026-0007 · D-01" (see [Deviation log](#deviation-log)).
- **Finalise** locks it, as a check is locked; a finding needs its title first. A spot check
  that found nothing can be finalised too: that something was looked at and was fine is worth
  knowing. Only an admin **reopens** or **deletes** one (the ⋯ menu), with its findings, their
  follow-ups and photos.
- **Print** (and Save PDF) gives the findings as cards with their photos, under the machine, the
  date, who did it, what was looked at and "Findings 3 · 1 open": two or four cards to a page,
  each with lines for the action taken, the date and a signature, or what was done when it is
  closed already. Address: `/spot-checks/{id}/print[?deviationsPerPage=2|4]`.
- **On the machine's page**, the section **Spot checks** under the final inspection lists them,
  the newest first: number, state, what was looked at, the date and who, the first photos, the
  number of findings and how many are still open. The heading sums them up ("3 · 2 open
  deviations").
- **No step of the build.** A spot check counts in neither the machine's status nor the
  dashboard's percentage, and Insights leaves its deviations out (its numbers are about the
  checklists). What it found counts where deviations count: the machine's open deviations, the
  dashboard's Open column and opened machine (which lists its spot checks under its checks), and
  a machine with an open finding does not read _Done_. A machine with a spot check cannot be
  deleted until an admin has deleted the spot check.
- **Found again.** The search finds a spot check by its number and by what was looked at; it is
  among "Continue where you left off" like the other checks.

It is stored as an inspection of a third kind, `spot`, on its machine: an empty checklist, its
findings as the inspection's extra deviations (the title is their `description`, the description
their `comment`) and `front.about` for what was looked at. So saving, finalising, follow-ups, the
log, the CSV and the printout are the code the other inspections use.

## Editing templates

A **machine template** is what everything written for a machine model is kept under: its
assembly instructions, its quality checks and its final inspections. The template itself is only
a name, a machine model and a picture: a holder, bound to none of the documents under it. It
needs none of them: a template made a minute ago and holding nothing is complete, and each
document is added when it is written. The three kinds work the same way: as many of each as the
model needs, each with its own draft, revisions, Publish, export and delete.

Machine templates are made, named and deleted by admins; contributors and admins write the
documents under each (a contributor's are published by an admin, see
[Contributors, publish requests and Compare](#contributors-publish-requests-and-compare));
inspectors see what is published, read-only. There is one template per machine model: **New template** offers the models that don't have one yet, and
**New machine model…** for a model launched since. Type its name; the code is suggested from it
as in [Settings](#settings) (the capitals and digits of each word, e.g. RigiMill MG → RMMG, with
a number added when that code is taken) and can be changed. The model is added to the machine
models in Settings along with the template. A code that a model or a template already uses (in
any case), or a name another model has, is refused. A new template is named after its model
until it is renamed.

### General cards

Not everything written is a machine model's own: CMM measurement, pre-assembly and the like are
done on many models. For these, **New template** offers **General** in the **Machine model**
list, between the models and **New machine model…**. A general card is named as typed ("CMM",
"Pre-assembly"), adds nothing to the machine models in Settings, and there may be any number of
them. It is a holder like a machine template, with an **Overview** (name and picture), an
**Assembly** tab and a **Quality checks** tab, and no final inspections. Its instructions and
quality checks are its own, not a model's: they are written, published and exported like any
other.

- **Templates page:** the general cards are listed under **General**, after the machine
  templates, in the same view (list or cards).
- **Assembly page:** a general card with published instructions is a card of its own, labelled
  **General**, after the machines (`/assembly/general/{card id}`).
- **Machines:** any machine, of any model, may be given a general card's instructions and quality
  checks: **Add instruction** and **Add quality check** on its page list them after the model's,
  with the card's name. **New machine** lists them too, under the card's name, but never ticks
  them: a machine gets one only when someone picks it. A general quality check is done as one of
  a machine's checks; it has the machine's model on its front page.
- **Everywhere else** (printouts, Compare, search, publish and change requests) a general card's
  documents are named by the card where a model's name would stand.
- **Deleting a card** deletes its instructions and quality checks with it, and the delete dialog
  names them. Machines keep the copies they were given.

The Templates page lists the machine templates, each with what it holds: its **Assembly**
instructions, its **Quality checks** and its **Final inspections**, each as how many there are
and their names ("(draft)" after one never published, "None" without any). **List** / **Cards** above the
list switches the view; each browser remembers its own choice. Cards show the cover photo whole
in a frame of one shape (16:10), so the photo, name, model, badges and footer line up across a
row of cards whatever the photos' proportions; a template without a cover photo has an empty
frame of the same size.

- **Overview: the template itself.** A template opens on its landing page: the **Template
  name**, the **Machine model** and the cover photo (scaled down in the browser to 1600 px on the
  long edge before it is uploaded), and a tile for each of the three things kept under it. These
  are saved as they are changed and are in effect at once: **the Overview has no Publish**, no
  revision and nothing that must be filled in. Its **⋯** menu deletes the template.
- **Three tabs that work alike:** **Assembly**, **Quality checks** and **Final inspections**.
  Each says in a line what it holds, has its actions on the right (**Import JSON** on all three,
  for those who write), and shows its documents as one list with the same row: title, _Rev n_ or
  _Not published_, _Unpublished changes_, the sections (or tasks) on one line under it, and the
  counts and last edit in columns at the end. An empty tab says so and offers the one thing to
  do next. A row opens the document: its editor for those who write, its latest published
  revision for everyone else. The last row of each tab adds another one (**New final
  inspection**, **New quality check**, **New instruction**).
- **A final inspection** is a document of its own under the template, and a template can have
  several: most models have one, some a start-up inspection beside the mechanical one. Each has
  a **Name**, which sets it apart and is what it is called: "Final inspection – Start-up" (a
  name that already starts with "Final inspection" is not prefixed twice). The first one of a
  template is suggested its template's name ("Final inspection – RigiMill MG"). Opened, it is
  laid out as a quality check or an assembly instruction is: breadcrumbs back to the tab
  (Templates › RigiMill MG › Final inspections), the title with Print preview, **Publish** and
  its **⋯** menu (**Export JSON**, **Compare versions**, and for admins **Delete final
  inspection**), then the front page beside the revision history, then the checklist. On the
  front page the name is edited; the model and the picture are the template's, shown there and
  changed on Overview.
- **Draft and revisions.** Every document under a template (each final inspection, each quality
  check, each assembly instruction) has one draft, which its writers edit, and numbered
  revisions, which never change once published. New machines and inspections use the latest
  revision. The header shows the draft's revision number, the latest published one and whether
  the draft has unpublished changes. A final inspection's revisions hold its name and its
  checklist, so renaming one is a change to publish; the template's name, model and picture are
  never part of a revision, so renaming a template, moving it to another model or changing its
  picture is not an unpublished change and applies to everything under it at once.
- **Autosave.** Changes are saved to the draft about a second after you stop typing; the header
  says _Unsaved changes_, _Saving…_ or _Saved_. A save that fails on the way (network, server) is
  retried, and _Retry_ saves at once. Closing the tab with unsaved changes asks first; following
  a link in the app saves first (and waits for a cover photo that is still uploading).
- **Signed out.** If the session ended (signed out in another tab, or it ran out), saving stops
  with "You were signed out": your changes stay on the page. Sign in again in a new tab (the
  banner's **Sign in** opens one), then choose _Retry_.
- **Conflicts.** Every save says which version of the draft it is based on. If another admin saved
  in between, nothing is overwritten: the editor shows "Someone else changed this – reload to see
  the latest version.", stops saving and offers **Reload** (in the banner and next to _Not
  saved_).
- **Publish.** In a document's editor, **Publish** freezes its draft as the next revision, with
  an optional change note. A final inspection needs a name, a section and at least one row; every
  section needs a title, and no row may be empty. Otherwise Publish lists the problems, with links that
  jump to each (**Go to it** leads to _Add section_ or _Add row_ when that is what is missing),
  and marks them in red. Publishing is only ever asked of a document that is being written: a
  template never has to have a final inspection.
- **Sections without rows.** A section may be published before it has rows: a heading for
  checkpoints still to be written. In the editor it says "No rows yet" with its **+ Add row**,
  and rows can be dragged into it. It keeps its number (4 stays 4), inspections show its heading
  with "No checkpoints in this section yet.", and it prints its heading over "No checkpoints in
  this section.", on a blank checklist and a report alike (see [Printing](#printing)).
- **Revision history.** Next to the front page: each revision with its date, who published it and
  the note. **View** opens that revision read-only.
- **Export and import (JSON).** A final inspection's **⋯** menu has **Export JSON**: its draft
  as shown, unsaved changes included, with its template's model and picture, saved as
  `<its name>.json`. On the Templates page, **Import
  JSON** reads such a file and checks it first (a file that isn't one is explained). You then
  pick a machine model without a template (or a new model) and the name, and the file becomes a
  new machine template with the file's checklist as its first final inspection, an unpublished
  draft. If no template here uses its rows' ids, it keeps them, so re-importing
  an exported template keeps its checkpoints' history in Insights; otherwise every section and
  row gets a new id. Images (cover, guide images) come along only if they are stored in this
  installation; the import says how many were left out. Files exported while templates had spare
  lines still import; their spare lines are left out.
- **Import into a machine template.** The Final inspections tab has **Import JSON** too, as the
  other two tabs have, for a machine that already has its template: the file's checklist becomes
  another final inspection under it, a new unpublished draft beside the ones it has. Nothing is
  replaced. Only the checklist is taken; the model and picture stay the template's. The dialog
  asks for its name: the file's to start with, or left to type when the template already has a
  final inspection by that name. The file's rows keep their ids if no other document uses them;
  otherwise they are new checkpoints.
- **Delete (admins).** A final inspection is deleted from its own **⋯** menu (**Delete final
  inspection**), as a quality check and an assembly instruction are: its draft and every
  published revision, for good; the template and the other documents under it stay. On the
  Overview, **⋯ → Delete template** deletes the template with everything it holds, and asks
  first, naming what goes with it: its final inspections and its quality checks. The model's
  assembly instructions are kept. Machines and inspections
  made from any of them are kept with their own copy of the checklist, their reports and their deviations.
  Insights still counts their deviations, showing each checkpoint as it was last inspected.
  Images stay in storage. Locally, deleting the seeded RigiMill MG template brings it back at the
  next `npm run dev`, because the seed imports it whenever none exists.

In the checklist:

| To                                          | Do                                                                  |
| ------------------------------------------- | ------------------------------------------------------------------- |
| Add a row below                             | `Enter` in a row; **+ Add row** at the end of a section             |
| Start a new section's rows                  | `Enter` in its title                                                |
| Delete an empty row                         | `Backspace` in it (holding it down only empties a row)              |
| Undo or redo any change                     | `Ctrl+Z`; `Ctrl+Y` or `Ctrl+Shift+Z`; the ↶ ↷ buttons in the header |
| Put back the last deleted row or section    | **Undo** at the bottom of the window, until the next such change    |
| Move between rows                           | `↑` / `↓` from the first or last line of a row                      |
| Add or edit a row's guide                   | The pictures (or the add-picture icon) at the end of its line       |
| Duplicate or delete a row                   | The icons that appear on hover or focus; on a tablet, its **⋯**     |
| Rename, duplicate, move or delete a section | Its **⋯** menu (deleting a section with rows asks first)            |
| Move a row or section                       | Drag its handle (⠿, left of it), also between sections              |
| Move it with the keyboard                   | `Tab` to the handle, `Space`, arrow keys, `Space` (`Esc` cancels)   |

Undo and redo cover every change to the draft (the front page, the checklist's text and
structure, guides), the last 100 steps, while the editor is open. Typing on in one field is one
step until a pause of 1.5 s. Each step is autosaved as any change is. A machine's own copy of a
check has no undo: deleting a row there deletes its result when it is saved.

Numbers (section 3, row 3.c) follow the position and change as rows move; each row keeps its
identity, which is what later phases key results and statistics on.

## Contributors, publish requests and Compare

A **contributor** writes the documents an inspector works from, and an admin signs them off. In
the editor a contributor has everything an admin has (rows, pictures, guides, undo, import,
export) except two things: there is no Delete, and **Publish** is **Request publish**.

- **Request publish** checks the draft as publishing does (the same problems are listed), takes
  a note on what changed, and puts the draft in line for an admin. Nothing changes for anyone
  else: machines and inspectors keep the latest published revision. The editor says _Waiting for
  sign-off_; the draft can still be edited meanwhile, by anyone who writes, and the admin
  publishes it as it is when they look. **Withdraw request** takes it back.
- **Review → Publish requests** lists what waits (oldest first) and what was sent back, with a
  count in the sidebar: for an admin the requests to answer, for a contributor their own that
  came back. **Review changes** opens the draft beside the latest revision.
- An admin answers on the Compare page or in the editor (the request is shown across both):
  **Publish** publishes the draft as the next revision, with the contributor's note as the
  change note (it can be reworded); the revision history then says who published it and who
  requested it. **Send back** needs a comment on what must change; the contributor sees it on
  the draft and on the list, changes the draft and asks again. A request is answered once: it is
  gone when the draft is published (by any admin, from anywhere) or when it is withdrawn.
- What stays with admins because it takes effect at once, without a revision: making or deleting
  a machine template, its name, model and picture, a new machine model, the order of quality
  checks, and a machine's own checklist.

**Review → Compare** (`/compare`, contributors and admins) sets two versions of a document side
by side: choose the document (grouped by machine model), then an older and a newer version. It
opens on what would be published (the draft beside the latest revision), or on the two latest
revisions when the draft has nothing new; any two revisions can be chosen, and "Nothing" on the
left shows everything as new. Rows are matched by their identity, not their position, so a row
that moved and was reworded is one changed row ("Moved: was 1.2"), not a removed and an added
one. Removed text is struck through in red on the left, added text underlined in green on the
right, word by word; added and removed rows and sections fill their own side; pictures show
which were added, removed, replaced or re-marked. Only what changed is shown, with a count of
what was left out, until **Show what did not change** is ticked. On a phone the two sides are
stacked, each labelled with its version. The editor's **Compare** link (revision history) and
**Compare versions** (its menu) open the same page for that document.

Publish requests are in the app only: no email is sent.

## Quality checks

In-process checks along a machine's build, before the final inspection: "Quality check – Pre
start up", several per machine. They live in the machine's template (their set-up, below) and are
done on a machine from _Quality checks_ in the sidebar (see
[Doing a quality check](#doing-a-quality-check)), and a check done prints (see
[Printing a quality check](#printing-a-quality-check)). Printing a quality check's blank form,
importing one from Excel, approvals, and protective equipment and tools per section come later.

- **The machine's page.** A template opens as its machine: "← Templates", the model's name and
  its tabs, Overview, **Assembly (n)**, **Quality checks (n)** and **Final inspections (n)** (see
  [Editing templates](#editing-templates)). The Templates page lists the machine templates; each
  card says "1 quality check" (or "No quality checks"), and the list's Quality checks column
  names them, "Frame (draft), Pre start up".
- **The Quality checks tab** shows the machine's quality checks as a list, numbered in the order
  they are done on a machine: the title, the department, the revision, the sections, and the rows,
  time and last edit. A row opens the quality check: the editor for contributors and admins, the
  latest published revision for inspectors. Admins change the order by dragging a row by its handle (or `Space`
  and the arrow keys on it); it is saved at once, and new machines offer their checks in it.
  Quality checks not ordered yet come after, by title.
- **New quality check** (contributors and admins): its Name (required), the in-process check, e.g. "Pre start
  up", which makes its title "Quality check – Pre start up" (shown as it is typed; a name that
  already starts with "Quality check" is not prefixed twice). A name another quality check of the
  machine has is pointed out, not refused. It starts as an empty draft with the department
  Quality.
- **The editor** works as the final inspection’s editor: one draft, autosave, conflicts, the leave
  warnings, Publish with a change note, the revision history, read-only revisions, Undo, drag and
  drop and the keys in the table above. Breadcrumbs lead back: Templates › RigiMill MG › Quality
  checks.
  - **Front page:** Name and Department (from the Responsible list in
    [Settings](#settings); a department removed since stays, "(not in the list)"). The title
    follows the name as it is typed. Nothing about the document is typed: as for final
    inspections, the revision is counted by publishing, and the published front page shows who
    published it, when, and the change note (the revision history has every revision's).
  - **Rows are cards:** the pictures on the left, then the ref and **What** (one line; `Enter` adds
    a row below), **How** (lines of its own), **References** (`Enter`, a comma or a semicolon adds
    one, as ISO 12100; × removes it; up to 20) and on the right **Time** in hours with one decimal
    ("0,5" works too) and the row's **⋯**: Pictures and information, Duplicate, Delete (with
    Undo). `Backspace` in an empty What removes the row only when it has nothing else.
  - Each section's header adds up its rows and time ("5 rows · 0.8 h"), and so does the
    checklist's heading ("3 sections · 20 rows · 0.8 h").
  - **Publish** needs a name, a section and a row; every section needs a
    title and every row its What ("Row 1.a needs “What to check”.").
- **Pictures and more information.** A row's picture, or **Add pictures**, opens the guide editor
  (see [Guides](#guides)) in a quality check's words: _More information_, and up to six pictures,
  each marked **Should look like this**, **Should not look like this** or **Info**, with a caption
  and arrows, boxes and labels drawn on it. The card shows the first picture with ✓ or ✗ and
  "+2" when there are more, and the start of the information. Read-only, a click shows them all.
- **Export and import (JSON).** **⋯ → Export JSON** saves the draft as shown, unsaved changes
  included, as `Quality check – Pre start up – RigiMill MG.json`. **Import JSON** on a machine's Quality checks
  tab reads such a file and makes a new, unpublished draft of that machine: its name can be changed
  first (the file's to start with), every section and row gets a new id,
  and pictures not stored in this installation are left out, as the import says. A quality check
  file is refused by the Templates page's Import JSON and a template file by this one, each
  saying where it belongs; template files import exactly as before.
- **Delete.** **⋯ → Delete quality check** asks first and goes back to the Quality checks tab.
  Deleting a machine template deletes its quality checks too: its dialog names them.
- **Not for final inspections.** A new final inspection offers published final inspections only; a
  quality check is started from _Quality checks_ (see below). Deleting a quality check (or its machine's template) never deletes the
  checks already done with it: each keeps its own copy.
- **Addresses:** `/templates/{id}/overview`, `/templates/{id}/assembly`,
  `/templates/{id}/quality-checks` and `/templates/{id}/final-inspections` (the tabs);
  `/templates/{id}/assembly/{instructionId}`, `/templates/{id}/quality-checks/{qcId}` and
  `/templates/{id}/final-inspections/{fiId}` (a document: its editor, or its latest revision for
  inspectors), the last two with `…/revisions/{n}`. Older addresses still lead there:
  `/templates/{anyId}` looks the id up and goes to what it is now, and
  `/templates/{id}/final-inspection` goes to the tab.

**How they are stored.** A quality check is a template (`templates/{id}/draft.json` and
`rev-{n}.json`) with `kind: "quality"`, `parentId` (its machine template), its
machine's `modelCode` (copied when it is made; the machine template's is what is used), `name`
("Quality check – Pre start up") and the front page in `quality` (`name`, `department`; a document
number, made by and date typed before those were dropped are ignored when read). A row adds
`how`, `references` and `timeHours`, each left out when empty; its pictures and more information
are its `guide`. Templates stored before quality checks existed have no `kind` and read as kind
`final`; one without a `parentId` is from when a template and its final inspection were one
document, and is split the first time it is read (see [API](#api)).

### Doing a quality check

Inspectors and admins do quality checks; only admins reopen a finalised one or delete one, as
for inspections. Everything an inspection does, a quality check does too: autosave, conflicts,
the deviation fields and photos, extra deviations, Finalise and Reopen, Delete and the keys.

- **The list.** _Quality checks_ in the sidebar (`/quality-checks`): number, Machine ID (with the
  model under it; "—" for a quality check started before they had one), the quality check's
  title, serial number, date, state (with rows filled while in progress) and NOK, newest first;
  searched by number, Machine ID, title or serial number, or one machine picked from the search
  box's drop-down, and filtered by model and state, as the inspections list. Final inspections are never listed here, nor quality checks under
  _Inspections_. A machine's checks are listed once they are started: before, they are on the
  machine's page.
- **Start a quality check** (`/quality-checks/new`): quality checks are done on a machine (see
  [Machines](#machines)): pick the machine (searched by Machine ID or serial number, each with its
  status), or make a **New machine**, then **Start** one of its quality checks. Starting gives it
  the next number of its own series, `QC-2026-0001` (counted like the inspections' FI- series,
  restarting every year), fills in its front page from the machine (Machine ID, model, serial
  number, today's date and you as _Checked by_), and opens it.
- **The machine's own copy.** It is the machine's copy of the quality check, made from its latest
  published revision when the machine got it: the rows with their how, references, time and
  pictures, and the front page's title and department. Later revisions, or deleting the quality
  check, never change it, unless an admin updates it (see [Machines](#machines)).
- **The page** (`/quality-checks/{id}`): the header with the number and machine, the quality
  check and its revision, the serial number, the save status, **Preview** and **Print / Save
  PDF** (_Entire report_, _Only checklist_, _Only deviations_ or _Instructions_, see
  [Printing a quality check](#printing-a-quality-check)), **Finalise** (or **Reopen**), the
  tabs _Checklist_ and _Deviations (n)_, the progress (`3 / 10 rows filled · 1 NOK`) and _Continue
  at 1.d_.
  The front page has, in a final inspection's order, the Machine ID, the machine model (fixed),
  Serial number, Date and Checked by, and the quality check it follows, read-only; nothing about
  delivery (no location or photo). A machine's check shows its Machine ID and serial number as
  text: they are the machine's, changed on it.
- **The rows.** Each section is a header with its number, title, rows and time ("5 rows · 0.6 h"),
  how many are done and **Set remaining to OK**. Each row is a card: its first picture on the
  left (✓ or ✗, "+1" for more), the ref and what to check, how, the references and the time, and
  **Pictures and information**; on the right (under the text on an upright tablet or a phone) large
  **OK**, **NOK** and **N/A** buttons, 52 px high on a touch screen, and the comment. A click on
  the picture, or **Pictures and information**, opens them read-only: _Should look like this_,
  _Should not look like this_ and _Info_ with their captions, and _More information_.
- **NOK** opens the deviation's fields on the card: Responsible, Category, Severity and up to two
  photos, added right there (file, camera, paste or drop) and marked up as on any deviation. The
  card gets a red bar. The _Deviations_ tab lists them as for an inspection, with extra deviations.
- **A row that is itself wrong** (the limit, the reference, an old picture) is flagged for the
  admins with the small flag beside its text, or `F` on its card: a short form for what should
  change, as on a step of an assembly instruction. It becomes a change request (_Review → Change
  requests_) that names the row, the quality check, the machine and this check; the check itself
  is not changed, and the row keeps whatever status it has. On a finalised check too.
- **Keys**, as on an inspection's checklist, on a focused card: `1`/`O`, `2`/`N`, `3`/`A`, `0`,
  `R`, the arrows, `J`/`K`, `C` for the comment, `G` for the pictures, `F` to flag the row, `Tab`
  into the card's fields, `Enter` on to the next row and `Esc` back to the card.
- **Finalise** needs every row's status, the Machine ID and the serial number; problems are listed
  with links, as for an inspection. One started before quality checks had a Machine ID gets one
  on its front page first.

**How they are stored.** A quality check done is an inspection (`inspections/{id}.json`) with
`kind: "quality"`, a `QC-` number from `config/quality-check-counter.json`, the quality check's
template id and revision, and its copy in `templateSnapshot` with the front page in
`templateSnapshot.quality`. Its front page's `machineName` is the Machine ID (empty on one started
before quality checks had one); `location` stays empty and it has no photo. Inspections
stored before quality checks could be done have no `kind` and are final inspections. Its
deviations go into the `deviations` table with `kind: "quality"`, so Insights counts them apart.

## Inspections

Inspectors and admins create and fill in inspections; only admins reopen a finalised one or
delete one.

- **New final inspection.** **New final inspection** on the list: final inspections are done on a
  machine (see [Machines](#machines)): pick the machine, or make a **New machine**, then **Start**
  its final inspection (it warns when its quality checks are not all finalised). Starting gives it
  the next number, `FI-2026-0042` (counting restarts every year, Swedish time; if the counter is
  ever lost, it carries on from the highest number in use), fills in the front page from the
  machine (Machine ID and serial number, which stay the machine's), the date (today), you as a
  participant (`Enter`, a comma or a semicolon adds more), the location (the default from the
  settings) and the template's cover photo (another can be added), and opens it.
- **A frozen checklist.** The inspection keeps its own copy of the template's latest published
  revision (the machine's copy). Later edits and revisions of the template never change it unless
  an admin updates it; the header shows which revision it follows. Inspections started before
  machines existed have no machine and work as before.
- **The list.** Number, Machine ID, serial number, model, date, state (with rows filled while in
  progress) and the number of NOK rows, newest first; started ones (a machine's final inspection
  not started yet is on the machine's page). Search by number, Machine ID or serial number, or
  pick a machine: the search box drops down every machine (of the model picked), narrowed as you
  type; picking one (click, or the arrow keys and Enter) lists only the inspections linked to it,
  and × goes back to all. Filter by model and state; the filters are kept in the address
  (`?q=&model=&machine=&state=`), so they survive opening an inspection and coming back (with
  the browser's Back or the page's _← Inspections_).
- **The page.** A sticky header with the number, machine, state, revision, save status,
  **Preview** (the printout at once, unsaved edits included, see [Printing](#printing)), **Print /
  Save PDF** (see [Printing](#printing)), **Finalise** (or **Reopen**), the tabs _Checklist_ and
  _Deviations (n)_, and the
  progress, e.g. `87 / 104 rows filled · 6 NOK`. _Continue at 3.b_ jumps to the first row without
  a status; the page opens with the focus on it, so `Enter` starts transcribing. The front page
  sits at the top of the Checklist tab and can be edited until the inspection is finalised. A
  participant's name counts as unsaved until it is added.

### Filling in the checklist

The checklist looks like the printed one. Each row has OK / NOK / N/A, a comment and a
_Responsible_ department, picked from the list in [Settings](#settings). A NOK row gets a red bar,
a _Category_ (optional, from the list in Settings) and a severity (minor unless you pick another).
A deviation's severity is a pill in its own colour wherever it is shown, on screen and on paper:
yellow for minor, orange for major, solid red for critical.
A value stored before it left the list stays, shown as "Mekanik (not in the list)". Click a row,
or use _Continue at_, then:

| Key                               | Does                                                                      |
| --------------------------------- | ------------------------------------------------------------------------- |
| `1` or `O`                        | OK, then on to the next row                                               |
| `2` or `N`                        | NOK; stays on the row for its comment                                     |
| `3` or `A`                        | N/A, then on to the next row                                              |
| `0`, `Backspace` or `Delete`      | Clears the status (so does clicking the selected one again)               |
| `R`                               | The rest of the row's section OK (as **Set remaining to OK**)             |
| `↓` / `J`, `↑` / `K`              | Next / previous row, across sections (`Home`, `End`: first, last)         |
| `C`                               | Into the comment                                                          |
| `G`                               | The row's guide, if it has one (`Esc` closes it)                          |
| `Tab`                             | Row → comment → responsible → category and severity (NOK rows) → next row |
| `Enter` in comment or responsible | On to the next row                                                        |
| `Esc` in a field                  | Back to the row                                                           |

In the Responsible and Category selects, letters and arrows pick an entry; they are never
shortcuts.

Keys typed in a field are text, never shortcuts; `Tab` carries on from a section's last row into
the next section. **Set remaining to OK** on a section header (or `R` on one of its rows) marks
every row of that section that has no status yet as OK: mark the exceptions, then fill the rest. A
row with a guide shows its icon (a camera when it has images); the icon or `G` opens the guide
(see [Guides](#guides)).

A section published without checkpoints (a heading for ones still to be written) shows its
heading and "No checkpoints in this section yet.", with nothing to set: the keys and `Tab` go from
the row before it straight on to the row after it, and the progress and _Continue at_ count only
rows.

### Deviations, saving, finalising

- **Deviation Summary.** The _Deviations_ tab has a card for every NOK row, in checklist order,
  then for each extra deviation: D-01, the row's ref (a link back to the row), its section, the
  checkpoint, comment, responsible, category and severity, and the deviation's photos (see
  [Deviation photos](#deviation-photos)). A row's comment, responsible, category and severity are
  edited in its checklist row. **Add extra finding** adds something found that no row asks
  about; it is edited on its card (Description, Comment, Severity, Responsible, Category) and
  removed with its bin icon, which asks first if anything was typed or a photo added.
- **Extra findings from the checklist.** Every section of the checklist ends with **Add extra
  finding**, and the checklist's heading has one for a finding that belongs to no section. It
  opens a dialog with the same fields and up to four photos (file, camera, paste or drop),
  saved as it is typed; **Done** returns to the row one was at. The finding is then a red line
  at the end of its section (D-nn, its description, severity and photo count; a click opens it
  again), and a card on the _Deviations_ tab headed _Extra finding · the section_. It prints,
  and shows in the deviation log, under that section. One closed without anything in it is not
  kept. On a quality check it works the same. A NOK row in the
  checklist shows _Add photo_ or _2 photos_ under Responsible; a click opens its card's photos
  (it is not a Tab stop, so transcribing is unchanged). Once finalised, the cards are read-only
  and a photo opens in a viewer.
- **Zooming a picture.** Every picture shown large (a photo, a guide's image, an assembly step's
  picture) can be zoomed, up to 800%: the wheel or a trackpad pinch zooms at the cursor, two
  fingers pinch, a double-click or double-tap zooms in on that spot and back out, and the
  buttons on the picture or `+` / `−` step through 150, 200, 300, 400, 600 and 800% (`0`, or a
  click on the percentage, fits it again). A zoomed picture is moved by dragging it or with the
  arrow keys. Pictures are stored at most 1600 px on the long edge, so far in it gets soft.
- **Autosave and conflicts.** As in the template editor: saved about a second after you stop,
  _Saved_ in the header, failed saves retried, a warning before leaving with unsaved changes. If
  someone else saved the inspection in between, nothing is overwritten: the page shows "Someone
  else changed this – reload to see the latest version.", stops saving and offers **Reload**.
- **Finalise.** Every row needs a status, and the front page a Machine ID and serial number;
  an extra deviation needs a description. Otherwise **Finalise** lists the problems, each a link
  to the place to fix it, and marks them in red until they are fixed. Then it saves what is
  pending and locks the inspection: the page becomes read-only and the API refuses changes. If
  the server could not update the deviation records, nothing is locked and **Try again** sends it
  again.
- **Reopen.** Admins only: makes a finalised inspection editable again; it counts as in progress
  until it is finalised again.
- **Delete.** Admins only, mainly to clear out trial inspections: **Delete inspection** in the
  header's ⋯ menu asks first ("Delete FI-2026-0012?"), then deletes the inspection, in progress or
  finalised, with its deviation photos, its rows in the deviation table and their follow-up, so
  Insights and the deviation log stop counting it. It can't be undone, and its number is never given out again. The machine photo
  stays (it may be the template's cover photo), and so does everything the template owns. Pending
  changes are saved first and autosave then stops. If someone else changed the inspection
  meanwhile, nothing is deleted and the dialog offers **Reload**. Afterwards the list says
  "FI-2026-0012 was deleted."

### The deviation table

Every inspection's deviations are copied into the table `deviations`, the source of the KPIs
(brief §4): one row per deviation, PartitionKey = model code, RowKey =
`{inspectionId}_{itemId or extraId}`, with the inspection's number, machine, serial number,
template revision, the row's section, ref and text, comment, resp, severity, category, date,
`finalised` and `createdAt` (when the deviation was first recorded), then `kind` (`final`, or
`quality` for a quality check's) and `checkName` (the checklist's name, "Quality check – Pre start
up"); rows written before these two were added have neither, are a final inspection's, and get
them at the inspection's next write. Then the [deviation log](#deviation-log)'s: the deviation's
number (`deviationNumber`, "D-03") and its follow-up (`status` open or closed, `action`, `closedOn`,
`closedBy`), copied from the inspection's follow-ups; rows written before these have none, are
open, and get them at the next write. Each write brings the table in line with the inspection and
its follow-ups: new and changed rows are written, rows of deviations that are gone (a NOK set back
to OK, a removed extra deviation) are deleted, unchanged rows are left alone.

- A **save** writes the inspection first, then the table. If the table update fails, the save
  still succeeds and the next save repairs the table. After updating the table, every write
  checks that neither the inspection nor its follow-ups changed meanwhile and updates it again if
  they did, so a slow update never leaves the table behind a newer save, finalise, reopen or
  closed deviation.
- **Finalise** and **Reopen** update the table first (its `finalised` flag decides what the KPIs
  count), then the inspection. If the table update fails, nothing changes and the request can
  simply be sent again.

## Deviation photos

Every deviation can have photos, marked up so that whoever fixes it sees exactly where: up to two
on a NOK row's deviation (an overview and a close-up, which fit its printed card in both layouts)
and up to four on an extra finding, which has no checkpoint to say what is meant. They print on
the report's deviation pages.

- **Adding.** **Add photo** on the deviation's card opens the file picker (a tablet offers its
  camera too). An image on the clipboard is pasted with `Ctrl+V` while the card's photo buttons
  have the focus, and an image file can be dropped on them. The photo is scaled in the browser to
  1600 px on the long edge and uploads while the editor opens straight away. A file the browser
  can't open as a picture (HEIC in Chrome, SVG) is refused with a message; transparent parts of a
  PNG become white.
- **Editing.** A click on a thumbnail opens the photo in the editor again; its **×** removes it
  (after asking). When it has as many as it may (two, or four on an extra finding) the Add button
  goes away.
- **Saving.** **Save** uploads the photo and, when it has marks, a flattened copy of the photo
  with them; then the card shows the copy and the inspection saves itself as usual. An upload
  that hangs gives up after a minute (Save tries again), and **Cancel** or `Esc` while saving
  stops the save and keeps the marks.
- **Leaving.** Marks and a caption are kept only by **Save**: going elsewhere in the app (Back, a
  link) while the editor has unsaved changes asks first, and closing the tab warns.
- **If the editor can't load** (offline, or a new version was deployed meanwhile), a small
  message says so and offers **Reload page**; the rest of the page and its changes stay.

The editor: tools on top, the photo filling the window, a caption and **Save** / **Cancel** at the
bottom. Mouse, finger and pen all work.

| To                            | Do                                                                                                         |
| ----------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Draw an arrow, box or ellipse | Pick **Arrow**, **Rectangle** or **Ellipse**, drag across the photo                                        |
| Write a label                 | **Text**, click where it goes, type, `Enter`                                                               |
| Draw by hand                  | **Freehand**, then draw                                                                                    |
| Pick a colour                 | Red, Green, Cyan, Yellow or White (also recolours the selected mark, or the label being typed)             |
| Move a mark                   | Drag it by its line, with any tool; with **Select and move** also by the inside of a box or circle         |
| Select a mark                 | Click its line (any tool) or its inside (**Select and move**); `Esc` lets go of it                         |
| Resize a mark                 | Select it, drag a handle: a box or circle by any side or corner, a label or freehand line by a corner      |
| Turn a mark                   | Select a box, circle, label or freehand line, drag its round handle (it snaps to every 45°)                |
| Change an arrow               | Select it, drag the dot on either end                                                                      |
| Nudge a mark                  | Arrow keys move the selected mark a pixel, with `Shift` ten                                                |
| Copy, layer or delete a mark  | Select it: **Duplicate mark** (`Ctrl+D`), **Bring to front**, **Send to back**, **Delete mark** (`Delete`) |
| Change a label                | Double-click it                                                                                            |
| Undo, redo                    | `Ctrl+Z`; `Ctrl+Shift+Z` or `Ctrl+Y` (also the buttons)                                                    |
| Cancel                        | `Esc` (a second one if a mark is selected) or **Cancel** (asks first if anything changed)                  |

Lines and labels are sized to the photo (a label is 4 % of its long edge), so they look the same
on screen, on a thumbnail and on paper. They stay visible on a black-and-white printer: yellow
and white lines have a thin dark outline (in the editor and in the flattened copy), labels have
one in every colour, and red and cyan print dark enough on their own.

**How they are stored.** A photo is `{ imageId, caption, annotations, renderedImageId }` in the
inspection: in the NOK row's result (`results[itemId].photos`) or in the extra deviation. The marks
are vectors, coordinates as fractions (0–1) of the photo's width and height, so they stay
editable. `renderedImageId` is the flattened copy: a JPEG (quality 0.9) at the photo's own size,
uploaded through `/api/images/upload-url` like any photo (`images/{id}.jpg`). A photo without marks
has none, and print uses the photo itself; changing only the caption keeps the copy. Photos stay
with a row whose status changes from NOK, but count and print only while it is NOK. Replaced
copies, removed photos and photos added and then cancelled stay in storage, like replaced cover
photos.

## Guides

A guide shows what a checkpoint should and shouldn't look like (brief §5.4): a short description
and up to six reference images, each marked **✓ Good**, **✗ Bad** or **ⓘ Info**, with a caption,
and drawn on with arrows, boxes and labels in the same editor as deviation photos (see
[Deviation photos](#deviation-photos)).

- **Writing one (contributors and admins).** In the template editor every row ends with its guide: the first
  three images small, each with a ✓ or ✗ for Good or Bad, and "+2" when there are more; an ⓘ
  for a guide of words only; and a faint add-picture icon for a row without one, so the rows
  that still lack pictures show at a glance. A click on any of them opens the guide editor
  (**Add guide**, or **Edit guide** once it has one). The guide's description shows as one grey
  line under the checkpoint, and the section's header counts its guides ("6 rows · 4 guides").
  The editor does not draw the paper's Comment, Status and Resp columns, which an inspector
  fills in and a template does not hold; **Print preview** shows them. Type the description, then add images with **Add image** (file picker; a tablet
  offers its camera), `Ctrl+V` of an image on the clipboard, or by dropping an image file anywhere
  on the dialog, also while typing. Text pasted into the description or a caption stays text, also
  when it comes from Excel or Word with a picture of itself. A new image opens in the photo editor straight away; a click
  on an image opens it again, its **×** removes it (after asking). Under each image: Good / Bad /
  Info (a new one starts as Info, saying nothing until it is marked) and its caption. Its **⠿**
  (top left) drags it to another place, verdict and caption with it, with a mouse or a finger;
  with the keyboard, `Space` on the ⠿, the arrow keys, `Space` to drop (`Esc` cancels the move,
  not the dialog). The order is the order inspectors see and that prints. A quality check's
  pictures work the same way.
- **Saving.** **Save** puts the guide into the draft, which saves itself like any other change.
  **Cancel** or `Esc` asks before discarding changes, and so does leaving the page while the
  guide editor has changes. **Remove guide** (after asking) takes the guide off the row. A guide
  without a description or images is no guide.
- **What inspectors see.** A guide is part of the checklist: it reaches new inspections with the
  next published revision. An inspection keeps the guides of the revision it was created from,
  like the rest of its checklist, so editing a guide later never changes an existing inspection.
- **Reading one.** On an inspection the row's icon, or `G` on the row, opens the guide read-only:
  the description, then the images with their verdicts and captions. `←` / `→` move between the
  images; `Enter` or a click shows one large, where `←` / `→` step through them (while it is
  zoomed they move the picture instead); `Esc` closes (the large view first, then the guide). The read-only template view and a revision page show a row's guide as the editor does (its
  images small at the end of the line), and a click opens the same viewer.

**How they are stored.** `item.guide = { description?, images }` on a checklist row, each image
`{ imageId, caption?, annotations, renderedImageId?, verdict }` (`good`, `bad` or `info`): a
deviation photo with a verdict, uploaded and flattened the same way. Guides are saved with the
template's draft, frozen in its published revisions and copied into each inspection's checklist
(`templateSnapshot`). Images that are replaced, removed or cancelled stay in storage.

## Printing

Printing is the browser's own: each print route shows a preview of A4 sheets, and **Print /
Save PDF** opens the print dialog. In it, in **Chrome or Edge**:

- **Destination**: _Save as PDF_ (or a printer). The paper size is A4, set by the page.
- **Margins**: _Default_. **Scale**: _Default_ (100 %).
- **Headers and footers**: off. The document prints its own footer.
- **Background graphics**: either way; the light grey header fills print regardless.

Chrome and Edge print the footer on every page: the inspection, machine, serial number and
revision bottom left, "Page X of Y" bottom right. Firefox and Safari can't; they print the left
part at the foot of each table (and of each page of reference images) and no page numbers. A
machine name longer than 60 characters is shortened in the footer.

**What to print.**

- **A quick look first**: **Preview** on an inspection shows the printed pages straight away in a
  full-screen window. Nothing is saved first and no print dialog opens. It shows what is on
  screen, including changes that are not saved yet, laid out as on paper and scaled to fit a
  tablet. It opens on the report; _Blank checklist_ and _Board sheet_ switch to those. Its **Print /
  Save PDF** does what the page's does. Escape or **Close** go back to the inspection. A
  template's **Print preview** never prints by itself, so it is the preview there.
- **From an inspection**: **Print / Save PDF** → _Blank checklist_, _Report_ or _Board sheet_. It
  saves pending changes, opens the preview in a new tab and the print dialog once everything
  (photos, fonts) has loaded. The preview's toolbar switches between the three.
- **From a template**: **Print preview**. From the editor: contributors and admins see the draft, marked
  "Draft – Rev N"; inspectors the latest published revision. From a revision page: that revision. It
  prints as a new inspection's blank checklist would, with an empty front page.
- **A quality check's instructions**: **Print instructions** on a quality check's template (its
  editor, its page for inspectors, a revision page), the same address. A manual for the operator
  at the machine, nothing to fill in: a cover (logo, the check's title and "Instructions", Machine
  model, Department, Revision, Published date and by whom, Size, and the sections as contents),
  then every row as the app shows it: ref, what to check and its time, How, References, More
  information, and its pictures two to a line, as marked up, each with "✓ Should look like this",
  "✗ Should not look like this" or "ⓘ Info" and its caption. A row's text and its first pictures
  never split; a section's title stays with its first row. A draft says "DRAFT – NOT PUBLISHED" on
  the cover and "Draft – Rev N" in every footer. Print or save it as a PDF; no Word export.
- Addresses:
  `/inspections/{id}/print?mode=blank|report|board[&deviationsPerPage=2|4][&appendix=1][&cards=1]`
  (without a mode: the report once finalised, else the blank checklist),
  `/templates/{id}/print[?revision=n]` (a quality check's: its instructions); `appendix=1` adds
  the reference images to a checklist, `cards=1` the deviation pages to a board sheet.

**The document** (brief §6):

- **Front page.** The logo top right, as on every printout and in the Word export; "Final
  Inspection", company name, the machine photo, Machine ID, Model,
  Serial number, Participants, Location and Date, signature lines (Inspected by, Date, Signature)
  and the checklist's revision bottom right ("Rev: 2", or "Draft – Rev 3" for a template's draft).
  A report also has its number, who finalised it and when, and "90 checkpoints: 82 OK · 6 NOK ·
  2 N/A · 8 deviations"; a report of an inspection in progress adds "N not checked", says
  "NOT FINALISED – DRAFT REPORT", and "Not finalised" in every footer. A report without a machine
  photo leaves its space blank; the blank and template forms show a "Machine photo" frame to
  stick one in. The photo gives way to long values; values far beyond the usual (dozens of participants,
  names near their 200 characters) move the signatures and revision to a second page.
- **Checklist.** One table per section: No. | Checkpoint | Comment | OK | NOK | N/A | Resp. Its
  title and column labels repeat on every page the section runs onto; a row is never split, and a
  section title never stands alone at the foot of a page. _Blank_: tick boxes and rows at least
  9 mm high for handwriting; findings that belong to no row go on the Deviation Summary. _Report_:
  the status as a symbol and a word (✓ OK, ✗ NOK, – N/A), a NOK row's severity above its comment
  ("Severity: Major"), and Resp. A section without checkpoints prints its title and column
  labels, then one line, "No checkpoints in this section.", blank or report; it keeps with its
  title but never holds the next section on its page. Word does the same.
- **Deviations**, starting on a new page. _Blank_: the Deviation Summary to fill in by hand, lines
  D-01 to D-24, filling the page (No. | Ref | Description | Severity | Category | Resp | Closed).
  _Report_: a card per deviation: "D-03 · 4.c · MAJOR" (an extra finding has no ref and says
  "Extra finding", or "Extra finding · Electrical cabinet" when it was added under a section), the
  section, the checkpoint or description, comment, Category and Responsible ("—"
  when none), its photos
  as marked up (with captions), and a "Closed · Sign · Date" line to sign off. A deviation without
  photos gets an empty frame to sketch in. "No deviations recorded." when there are none.

The printed checklist's narrow column and the blank summary keep the paper's short "Resp" label;
the cards and the screens say Responsible.

**2 or 4 deviations per page.** The report's toolbar has _Deviations: 2 per page | 4 per page_
(kept in the address). With 2, a card has the full width and half a page: one photo prints at
about 10 × 8 cm. With 4, each card is a row, the text on the left and the photos on the right: one
photo prints at about 7 × 5 cm. Cards share their page equally, and a card whose text needs more
room takes it from the others, but with 2 a photo never prints under 5 cm: a card with much text
then has a page of its own. If the cards don't all fit, the page holds fewer and the next card
starts the next page; a card is never split. A card too tall to share a page of four gets a page
of its own, laid out full width as with 2. Only a card whose text alone is longer than a page
(thousands of characters) runs on to the next page, with its photos whole. 2 per page is the
default, or 4 when no deviation has a photo (an address choice always wins).

On a phone or tablet the print route and the Preview fit the sheets to the screen; paper is always
printed 1:1.

Everything is laid out for black and white: statuses and severities in words, light grey fills,
thin rules. Colour only adds to that: a light tint behind a recorded status in a checklist (green
for OK, red for NOK, amber for N/A), in a final report and in a quality check's, and a deviation's
severity on its card and on the board sheet (yellow for minor, orange for major, red with white
text for critical, as in the app). The words say the same without it, and the colours print as
greys that still tell the three apart. Inter is bundled with the app, so a printout looks the same
offline.

### The board sheet

**Print / Save PDF** → _Board sheet_ on a final inspection or a quality check (and _Board sheet_ in
their Preview and print toolbar) prints the action list for the board at the machine: what is left
to fix, for the people who fix it.

- **Read from a step away.** The Machine ID as the heading (the check's number without one), with
  the model, serial number, number and revision under it and "Action list · Final inspection –
  RigiMill MG" above; then **Open 6 of 7**, how many each responsible has, and when it was
  printed, since paper goes stale.
- **Only what is open.** A deviation closed in the [deviation log](#deviation-log) is left out,
  and a line at the end says how many were. With nothing open it says "Every deviation is closed."
  (or "No deviations recorded.").
- **One table per responsible**, in alphabetical order, each with its count; deviations nobody is
  responsible for yet come last, under "No responsible yet" in a dashed frame. Within a table the
  most severe first.
- **A row to tick off:** Done (a box) | No. (D-03 and "Row 2.b", or "Extra finding") | What is
  wrong (the comment, with the checkpoint small under it; the checkpoint alone when nothing was
  written) | Severity | Sign | Date. A table's heading and column labels repeat on a new page and
  a row is never split.
- **A QR code** top right opens the machine's open deviations in the deviation log (the check
  itself when it is linked to no machine), where the photos are and a deviation is closed. Ticking
  the paper closes nothing: the line under the summary says to close it in the app or tell the
  inspector.
- **With deviation pages** (a tick box in the toolbar and the Preview, `cards=1` in the address)
  prints the open deviations' cards after the sheet, photos included, 2 or 4 to a page as in a
  report: a final inspection's with its "Closed · Sign · Date" line, a quality check's with its
  lines for the action taken. Without it the sheet is usually one page.

It has no Word export and no reference images.

### Printing a quality check

A quality check done on a machine prints on the same A4 paper as a final report, black and white
throughout, to be filed at the machine and signed there. Guide pictures only in the instructions
(the checklist and the cards are for results), and no Word export or reference images.

- **Preview** on the quality check's page shows it at once, unsaved edits included, as on an
  inspection (Escape or **Close** go back, **Print / Save PDF** or Ctrl+P prints what is shown).
  Its header has **Entire report | Only checklist | Only deviations | Board sheet |
  Instructions** and **Deviations: 2 per page | 4 per page** (where there are cards); it opens on
  the entire report.
- **Print / Save PDF** → _Entire report_, _Only checklist_, _Only deviations_, _Board sheet_ (see
  [The board sheet](#the-board-sheet)) or _Instructions_ saves pending changes
  and opens the print page in a new tab, which prints once everything has loaded. Its toolbar has
  the same choices, kept in the address, and **Rev N** after what is printed.
- Address:
  `/quality-checks/{id}/print?mode=report|checklist|deviations|board|instructions[&deviationsPerPage=2|4][&cards=1]`;
  the entire report without a mode. `/inspections/{id}/print` of a quality check leads there (and the
  other way round for a final inspection), with the same choices.

**Entire report.** Everything, in this order: the front page, the checklist, the deviations and
the instructions.

- **Front page:** the logo and the number (`QC-2026-0004`), the check's title ("Quality check –
  Pre start up"), the company name, "Finalised 2026-11-06 14:32 by Anna Andersson" (or "NOT
  FINALISED – DRAFT REPORT" in a box), then Machine ID, Machine model, Serial number, Date,
  Checked by and Department; a summary in numbers (Rows, OK, NOK, N/A, Not filled while some are,
  Deviations) with "5 sections · 20 rows · 2.6 h"; and at the foot of the page the sign-off lines,
  _Checked by · Signature · Date_ and _Deviations closed / approved by · Signature · Date_, with
  "Rev: 2" bottom right. A field without a value keeps its line to write on.
- **Checklist:** a table per section, its heading with the number, title, rows and time ("5 rows ·
  0.6 h"), and the columns Ref | What to check | Result | Comment. Under what to check, how (smaller)
  and the references (smaller, grey). The result as a mark and a word, ✓ OK, ✗ NOK (boxed) and –
  N/A, or "Not filled"; a NOK row's comment starts with its card, "D-02 · Major". Headings repeat
  on every page a section runs onto and rows never split, as on a final report.
- **Deviations:** the final report's cards ("D-03 · 4.c · MAJOR", the section or "Extra finding",
  the checkpoint or description, comment, Category, Responsible, photos), 2 or 4 to a page, each with
  lines to fill in at the machine: _Action taken_ (two lines), _Closed on_ and _Signature_. With
  4 to a page the lines run across the whole card. "No deviations recorded." when there are none.
- **Instructions:** last, as _Instructions_ below prints them but without their cover (the front
  page already says what they are for): the rows with how, references, time and pictures.

**Only checklist.** The first page starts with the short header of _Only deviations_ (below), its
last line the result ("15 OK · 2 NOK · 1 N/A", and how many are not filled while the check is
being done). The checklist follows as in the entire report, then _Checked_ with _Name · Signature
· Date_. No cards and no instructions. The PDF ends in "– Checklist" ("– Draft checklist" in
progress).

**Only deviations.** The first page starts with a short header: logo and number, the title, "NOT
FINALISED – DRAFT REPORT" while it is in progress, then Machine ID, Machine model, Serial number,
Date, Checked by and how many deviations there are. The same cards follow, and after the last one
_All deviations closed_ with _Name · Signature · Date_, under the last card or, when it doesn't fit
there, on a page of its own. The first page holds fewer cards for the header. Without deviations
the page says "No deviations recorded." and has nothing to sign.

**Instructions.** The check's rows as a manual for the operator, as the check has them (a
machine's own copy, with its own rows): the same document as a quality check template's **Print
instructions** (see [Printing](#printing)), pictures included and nothing filled in, whatever the
check's state. Its cover names the machine: Machine ID, Machine model, Serial number, Quality
check (its number), Department and Checklist ("This machine's copy, based on Rev 2", or "Rev 2"
for a check on no machine), then Size and the contents. Its footer is the report's, without "Not
finalised": the instructions don't change with the check. The PDF is named
`QC-2026-0004 Magellan#1 RigiMill MG – Pre start up – Instructions`.

**Footer.** Every page: "QC-2026-0004 · Quality check – Pre start up · Magellan#1 · RigiMill MG ·
S/N RM-2026-016" bottom left (the Machine ID left out when there is none, "Not finalised" added
while in progress) and "Page X of Y" bottom right, in Chrome and Edge.

The PDF is named like `QC-2026-0004 Magellan#1 RigiMill MG – Pre start up – Quality check report`
(`– Draft report`, `– Deviations`, `– Draft deviations`).

### Printing an assembly instruction

`/templates/{id}/print[?revision=n][&tasks=1,3][&cover=0]`, reached with **Print** where an
instruction is read (the revision shown there) and **Print preview** where it is written (the
draft). The preview's toolbar chooses what goes on paper:

- **Print: All 12 tasks** opens the list of tasks to tick (Select all, Clear). The entire
  instruction, or only the first task, or the third and the seventh. A task keeps its number in
  an extract, so step 3.2 is step 3.2 on every printout.
- **Cover page**, on to start with: the logo, the instruction's name, a framed
  **UNCONTROLLED WHEN PRINTED · Rev 3** with what that means ("This copy is Rev 3, printed
  2026-12-08. It is not updated when the instruction changes: check in the app that Rev 3 is
  still the latest before working from it."), the machine model, revision, who published it and
  when, its size, what was printed (the entire instruction, or "Tasks 1, 3 of 12 (an extract)")
  and the tasks printed as contents.

Then the tasks, each step as the app shows it: what to do and its time, the instructions, who
does it, bolts, part numbers and assy, documents (a server path written out) and its pictures,
two to a row with Right or Wrong and the caption. A step is never split over two pages.

**Every page says what the copy is.** The page footer reads
`HHV-3 24-Tools scheme · Rev 3 · Uncontrolled when printed · Printed 2026-12-08` (with
`Tasks 1, 3 of 12` for an extract) beside "Page X of Y", and the same line is framed over the
first task, also when the cover is left out. A draft says "Draft – Rev 4" in all three places,
"DRAFT – NOT PUBLISHED" on the cover and over the first task, and "Do not build from it." The
PDF's name is `HHV-3 24-Tools scheme – Rev 3 – Tasks 1, 3 of 12 – Assembly instruction`.

The choices are kept in the address, so a printout can be linked or opened again as it was. The
instruction bound to one machine (signed off step by step) is not printed from here.

### Reference images (appendix)

**Include reference images** in the print toolbar (kept in the address as `appendix=1`) adds the
guides' images (see [Guides](#guides)) after the deviations, starting on a new page headed
"Appendix · Reference images": every row whose guide has images, in checklist order, with its ref
and checkpoint, the guide's description and the images two to a row, each about 9 × 7 cm as
marked up, captioned "3.c · ✓ Good" (or ✗ Bad, ⓘ Info) and with its own caption below. An image
never parts from its caption, and a row's heading always has its first images under it. Rows
whose guide has no images are left out; a checklist without any shows the box greyed out, with "No
reference images in this checklist". It works for the blank checklist, the report and the template
preview, and an inspection prints the guides it was created with.

### Word export

**Export to Word (.docx)** in the print toolbar saves what the preview shows as an editable Word
file, made in the browser: the front page, one table per section with the same columns (blank:
☐ boxes; report: ✓ / ✗ / – and the word, a NOK row's severity in its comment), the deviations
(blank: the D-01 to D-24 table; report: a framed block per deviation with its photos and a line
to sign it off), the reference images when they are included, and the footer with
"Page X of Y". It is A4 portrait with the print margins; header rows repeat on every page and rows
and deviation blocks never split (only one taller than a page may, so that Word doesn't cut it
off), but Word lays out its own pages, so they break differently from the PDF. The text is Arial, which every Word installation has. The file is named like the PDF:
`FI-2026-0042 RigiMill MG – Volvo Skövde – Inspection report.docx` (`– Blank checklist`,
`– Draft report`, a template's `… – Checklist preview`); a very long name is shortened before
that last part. The Word library is loaded only on the first export.

## Light and dark theme

**System**, **Light** or **Dark**, at the bottom of the sidebar (and in the tablet menu). System
follows the device's own light or dark setting and is the default. A choice is kept in this
browser (localStorage) and also applies to the sign-in and no-access pages. Printouts, the print
preview and the quick Preview always show white paper, whatever the theme. In the dark theme the
logo has a white wordmark (`app/public/modig-logo-dark.png`).

## Deviation log

For everyone signed in. One _Deviations_ in the sidebar (under Checks) opens a page with three
tabs, **Quality check** (`/deviations/quality`), **Final inspection** (`/deviations/final`) and
**Spot checks** (`/deviations/spot`: the findings of the [spot checks](#spot-checks)).
Each lists every deviation of that kind, NOK rows and extra deviations, with its follow-up: the
overview the Excel deviation log gave, of what is still open and what has been closed, per machine
and per responsible. The kinds are never shown together: a tab is a log of its own, with its
own address, CSV and printout ("Quality check deviations", "Final inspection deviations", "Spot
check deviations").
`/deviations` opens the tab used last on that device (Quality check the first time); switching
tabs keeps the filters, so "closed, HHV 3" in one is "closed, HHV 3" in the other.

- **Summary.** Open, Closed (with its share of all) and Open more than 30 days (in red when there
  are any), under every filter but the status. Under them, the open deviations per responsible as
  chips: a chip picks that responsible, and again shows all of them.
- **Filters**, kept in the address so a view can be shared: **Open | Closed | All** (Open to start
  with), a search (every word must appear somewhere: Machine ID, serial number, number, deviation
  ID, checkpoint, comment, action…) whose drop-down lists every machine to pick one (only the
  deviations of the inspections linked to it), the model, the responsible ("Not assigned" for
  none) and the category ("No category").
- **By machine.** A card per machine: its Machine ID and serial number, the model, the inspection
  and its date (a link to its Deviations tab), "In progress" while it is, and "3 open · 9 closed"
  with a bar. A machine record's checks are under it, named as the machine is now (its Machine ID a
  link to its page), all its quality checks together, each naming its check; an inspection
  without a machine is grouped by its Machine ID and serial number (a quality check's title too).
  Machines with open deviations come first, then the newest. A machine inspected twice lists both
  inspections.
- **Each deviation:** its ID, "QC-2026-0004 · D-03" (a link to it on the inspection's Deviations
  tab), the severity, the ref and checkpoint (or an extra deviation's description), the comment and
  what was done; Responsible, Category, Found (the day it was first recorded and, while it is
  open, how many days ago, in red after 30) and the status, with when and by whom it was closed.
  A table on a desktop, a card each on a tablet or a phone.
- **Close…** asks Action taken (optional), Closed on (today to start with, never a day to come)
  and Closed by (you to start with); **Close deviation** shows it closed at once while it is
  saved. A closed one has **Edit** (the same fields) and **Reopen…**, which asks first: what was
  done stays, the date and name are cleared. If saving fails, it goes back as it was and the page
  says why. A deviation closed while only open ones are listed leaves the list, and the page says
  where it went.
- **200 at a time.** The page draws whole machines until 200 deviations are shown, then **Show
  more**; the summary and the count above the list are of everything the filters leave. A search
  or another filter starts from the top again.
- **On the inspection.** An inspection's or quality check's Deviations tab shows each deviation's
  status, when and by whom it was closed and what was done, with the same Close… / Edit /
  Reopen…, also once it is finalised: closing a deviation doesn't change what the inspection
  found (the row stays NOK). A deviation just marked is saved first.
- **Export CSV** saves what the filters show as a file like the Excel log: Machine ID, Serial
  number, (Quality check,) Model, Inspection (Quality check no.), Date, Deviation ID, Description,
  Comment, Action, Category, Severity, Responsible, Status, Found, Closed, Closed by; UTF-8 with a
  byte order mark and semicolons, as the Insights CSV. It is named after the filters:
  `Quality check deviations 2026-11-06, open, RMMG.csv`.
- **Preview** and **Print / Save PDF** print what the filters show, for the copy kept at the
  machine: pick a machine (and status, responsible…), then print. Two layouts:
  - _Checklist_: under a header (logo, title, Printed, Status and the filters in use, "5
    deviations · 3 open · 2 closed"), one table per machine as on the page (Machine ID, S/N,
    model, its inspections, "3 open · 2 closed"), its title and column labels repeated on every
    page: Done (a box to tick; ✓ for one closed in the app) | Deviation (ID, severity, check and
    section, the checkpoint, comment) | Responsible | Category | Action taken · Sign · Date (lines to write on; for one closed in the app, the day, who and what was done).
  - _With pictures_: the same header, then a card per deviation as a quality check's report
    prints them, with the machine and check on each card, its photos (as marked up) and lines for
    Action taken, Closed on and Signature (or how it was closed), 2 or 4 to a page.
    Both end with _All deviations above closed_ · Name · Signature · Date while some are open. The
    preview opens on the checklist; Print / Save PDF → _Checklist_ or _With pictures_ opens the
    print page in a new tab, which prints once everything has loaded; its toolbar switches the
    layout. Address: `/deviations/final/print`, `/deviations/quality/print` and
    `/deviations/spot/print`, with the page's
    filters and `layout=list|cards[&deviationsPerPage=2|4]`. Footer: "Quality check deviations ·
    Magellan#1 · Open · Printed 2026-11-07" and "Page X of Y".
- A NOK row set back to OK leaves the log, as it leaves the deviation table; marked NOK again, it
  comes back with its follow-up (it is the same checkpoint of the same inspection).

**How it is stored.** An inspection's follow-ups are one blob, `follow-ups/{inspectionId}.json`,
by deviation key (a row's item id, an extra deviation's id): `status`, `action`, `closedOn`,
`closedBy`, `updatedAt`, `updatedBy`. A deviation without one is open. They are not in the
inspection, so closing a deviation never changes its version and its open page goes on saving
without a conflict. The blob is written over the version read and read again on a clash, so two
deviations closed at once both land. The deviation table carries each follow-up with its row (see
[The deviation table](#the-deviation-table)), so the log is one table query, plus the inspection
list, which leaves out rows of inspections deleted since; rebuilt from the blobs, the table gets
them back. Deleting an inspection deletes its follow-ups.

## Insights

Admins only (Insights in the sidebar). The numbers come from the inspection list and the
`deviations` table, so the page needs one blob listing and one table query.

**Final inspections | Quality checks**, at the top of the page, says which it shows: the two are
never counted together. Final inspections are the default (`/insights`, so every link made before
keeps showing what it did); quality checks are `/insights?kind=quality`. Everything below follows
the choice in its own words: the headline numbers ("Quality checks finalised", "Deviations per
check"), the panels, the top 10 ("Of checks"), the CSV export and the report. For quality checks
a **Quality check** menu next to the model picks one quality check by its title (`&check=Quality
check – Pre start up`), on every machine that has it; with a model, on that machine. Switching
keeps the period, the model and in-progress, and drops the quality check. A quality check's CSV
has the same columns with `checkName` (its title) after `machineName` (its Machine ID), and is
named `Quality check deviations 2026-01-01 to 2026-10-31, RMMG, Pre start up.csv`; its
report is the **Quality check deviation report**, which also states the quality check, and its
PDF is named the same way.

- **Filters**, in one row above everything they scope, and in the URL, so a view can be shared:
  the period, the model, the **Machine** (`&machine={id}`: only the inspections linked to that
  machine; its choices are the machines with inspections of the kind, of the model picked), and
  **Include inspections in progress** (off: only finalised inspections count, as the brief asks).
  Without a machine every inspection counts, those without a machine too. Dates are the
  inspection's front-page date. The periods:
  - **Last 12 months** (the default), **This year**, **Last year** and **All time** are relative:
    a link to "last 12 months" shows the 12 months before the day it is opened. The dates they
    cover today show next to the menu.
  - **Single month**: one month from a menu (`?period=month&month=2026-10`), its first to its
    last day.
  - **Month range**: a from month and a to month, both included
    (`?period=months&fromMonth=2026-01&toMonth=2026-06`).
  - **Custom dates**: any two dates (`?period=custom&from=2026-02-10&to=2026-05-20`).
- **Choosing months:** the month menus list every month from the first inspection's (whatever the
  filters) to the current one, newest first, as "2026-10". Switching to a month, a month range or
  custom dates starts from the dates on screen: "Last year" becomes 2025-01 to 2025-12, so the
  numbers don't jump until you narrow them. A range that ends before it starts says so under it
  and shows no numbers until it makes sense. A selection without inspections says which ("There
  are no finalised inspections in 2025-08.") and offers **Show all time**.
- **Headline numbers:** inspections finalised (with in-progress ones, how many of each),
  deviations (NOK rows plus extra deviations), deviations per machine (deviations ÷ inspections),
  and the first-pass rate: the share of checked rows that were OK. N/A rows were not checked, so
  they don't count either way.
- **Top 10 recurring checkpoints**, the most important table: grouped by the row's stable id, so
  a checkpoint keeps its history when it moves or is reworded. It shows where the checkpoint is in
  the template's latest published revision (ref, text, section), how many inspections it failed in,
  and that as a share of the inspections whose checklist had the row: an inspection made before
  the row was added says nothing about it. A row removed since shows its last ref and text, marked
  "No longer in the checklist".
- **Charts:** deviations per month (a line; every month of the period, empty ones included),
  by severity (one bar split into minor, major and critical), and per section, per model, by
  responsible and by category (ranked bars). Sections, responsibles and categories are grouped
  ignoring case and surrounding spaces, in the spelling most rows use; extra deviations and
  deviations without a responsible or category come last ("Not assigned", "No category").
- **Export CSV** saves the deviation rows behind the page, under the same filters: the table's
  18 columns in the brief's order, with `category` after `severity`, oldest inspection first, rows
  in checklist order. It is UTF-8 with a byte order mark and semicolons, which is what Excel with
  Swedish regional settings opens directly; Power BI reads it too. A cell that starts with `=`,
  `+`, `-` or `@` gets a leading `'` so that Excel never runs it as a formula. The file is named
  after the filters, e.g.
  `Deviations 2025-12-01 to 2026-11-03, RMMG.csv`.

If some deviation records can't be read (a row edited by hand, say), the page says how many are
left out, so its numbers may be too low; the API log names the first problem.

The chart library (Recharts) loads only when Insights opens.

### Report

**Preview report** and **Print report**, next to Export CSV, turn the page into a printed
deviation report: the same numbers, for exactly the filters chosen on the page.

- **Preview report** shows the A4 pages at once in a full-screen window, scaled to fit a phone
  or tablet, on light paper in either theme. Its **Print / Save PDF** (or Ctrl+P) prints them;
  Escape or **Close** go back to Insights.
- **Print report** opens the report in a new tab, which opens the print dialog once it has
  loaded, as an inspection's Print / Save PDF does. The print dialog's settings are those under
  [Printing](#printing). The tab's toolbar leads back to Insights with the same filters.
- **Include deviation list**, in the preview and the print toolbar, adds every deviation behind
  the numbers on pages of their own (greyed out when there are none).
- Address: `/insights/report?<the Insights page's filters>[&deviations=1]`, for admins only.

**What it says**, A4 portrait, in black and white, each part in a light card (the short ones two to
a row):

- **The header:** logo, "Deviation report", the company name, then what the report covers:
  _Period_ ("2026-10" for a whole month, "2026-01 – 2026-10" for whole months, otherwise the
  dates, such as "2025-12-01 – 2026-11-05 (last 12 months)", or "All time"), _Model_ ("All
  models" or its name), _Inspections_ ("Finalised only" or "Finalised and in progress") and
  _Generated_ (date, time and who). If some deviation records could not be read, it says so, as
  the page does.
- **Headline numbers:** the four tiles' figures, each with what it counts.
- **Deviations per month:** columns for one or two months, a line from three on, and under it
  each month's deviations and inspections, a year to a row.
- **By severity and Per model** side by side, then the top 10, **Per section**, and **By
  responsible and By category** side by side: tables with every entry (no "Show all"), its count,
  its share of all the deviations and a bar as long as the count against the largest; per model
  its inspections, deviations, deviations per machine and share.
- **Top 10 recurring checkpoints:** rank, ref, checkpoint ("No longer in the checklist" under a
  removed one), section, the model when there are several, how many inspections it failed in and
  that as a share of the inspections whose checklist had it ("50% of 4").
- **The deviation list**, when included: each inspection's deviations under a line naming it
  (number, date, model, machine and serial number, "In progress" when it is), with ref,
  checkpoint and comment, severity, category and responsible, in the order of the CSV export.
  Refs and checkpoints are as they were inspected.
- **When no inspection matches**, "No inspections match these filters" instead of the tables.

Each part stays on one page with its heading when it fits; tables repeat their column labels on
every page they run onto. Chrome and Edge print "Deviation report · 2026-10 · RigiMill MG" bottom
left and "Page X of Y" bottom right; Firefox and Safari repeat the left part under the deviation
list. The PDF is named after the filters, as the CSV is: `Deviation report 2026-01-01 to
2026-10-31, RMMG.pdf`, `Deviation report 2026-10, RMMG.pdf`, or `Deviation report start to
2026-11-05.pdf` for all time (`, incl. in progress` when they are included).

## Settings

Admins only. The Settings page has two cards: _Users & access_, the people who may use the app
(see [Auth model and roles](#auth-model-and-roles) and [Invite users](#5-invite-users)), and
_Models, lists & reports_, described here. Everything in _Models, lists & reports_ is saved
together with one **Save**. Problems (an empty name, a code with other characters, a name that is
already on its list, ignoring case) are listed after the first try, and the first one gets the
focus. Leaving the page with unsaved changes asks first. If someone else saved the settings in
between, nothing is overwritten: the card says so and offers **Reload**.

- **Machine models.** A name and a short code each. A new model's code is suggested from its name
  ("RigiMill MG" → RMMG, with a number added when that code is taken) and can be changed until it
  is saved: letters and digits only. After that the code stays, because templates, inspections
  and the deviation records carry it. Removing a model asks first. Templates and inspections that
  use it keep its code and show the code where its name was. New templates can't be made for it.
- **Responsible** (who fixes a deviation) and **Deviation categories** (what kind it is). These
  are the choices offered on every deviation, in this order. Add an entry (type it and press
  Enter), rename it in place, move it up or down, or remove it. Each list starts from the
  defaults: Mechanical, Electrical, Media, Quality, Design, Software, Purchasing; and Markings &
  labels, Wrong assembly, Missing parts, Damage & scratches, Loose or wrong torque, Leakage,
  Cleanliness, Cabling & routing, Function & adjustment, Software & parameters, Documentation,
  Safety. Removing or renaming an entry doesn't change deviations that already use it.
- **Default location** for new inspections, and the **company name and logo** on printed reports
  and Word exports. Without a logo of its own, the Modig logo is used.

## API

Managed Functions under `/api`, all JSON. Every function checks the role itself; errors are
`{ error, message, details? }`. Saves (settings too), publishing, finalising, reopening and
deleting a template or an inspection need the document's `ETag` in `If-Match` and get `412` if
someone else changed it. A `503` with `unavailable` means nothing was changed and the same request
can be sent again.

A quality check goes through the template routes. `POST /api/templates` with `{ kind: "quality",
parentId, name }` makes one under the machine template `parentId` (404
if there is none, 400 if it is a quality check); `POST /api/templates/import` with `{ kind:
"quality", parentId, name, file }` imports a quality check file. The list gives each
quality check its front page, section titles and total time.

A final inspection goes through them the same way: `POST /api/templates` with `{ kind: "final",
parentId, name }` makes one under the machine template `parentId`, and
`POST /api/templates/import` with `{ kind: "final", parentId, name, file }` adds a template
file's checklist as another one (contributors; 201 with the same answer as the other imports).
Without a `kind` (or with `"machine"`) the two routes make a machine template (admins): the
holder alone, or from a template file the holder and its first final inspection (the answer's
`finalInspectionId`). A machine template (`kind: "machine"`) has no checklist and no revisions:
saving one with sections, publishing it and starting an inspection from it are 400. A final
inspection and a quality check are always given with their machine template's model (and a final
inspection with its picture), whatever they recorded.

A general card is `POST /api/templates` with `{ general: true, name }` (admins): a machine
template without `modelCode`, which never gets one. Its quality checks are made with `{ kind:
"quality", parentId }` as for any machine template, and have no `modelCode` either; its assembly
instructions with `{ kind: "assembly", parentId, name }` (create or import), instead of a
`modelCode`. A final inspection under it, and an assembly instruction with the `parentId` of a
model's machine template, are 400. Deleting a card deletes its quality checks and instructions.
A machine of any model can be given its documents (`POST /api/machines`, `/checks`, `/assemblies`);
its copy takes the machine's model. A general quality check is not started on its own
(`POST /api/inspections` is 400): it is a machine's.

Templates stored before a machine template and its final inspection were two documents (kind
`final` without a `parentId`) are split the first time they are read: the stored document keeps
its id and becomes the final inspection, and a machine template is made for it. See DECISIONS.md.

A quality check done on a machine goes through the inspection routes. `POST /api/inspections`
with a published quality check's id and `{ front: { machineName, serialNumber, participants, date
} }` starts one: `kind: "quality"`, the next `QC-` number (409 when the quality check was never
published, 400 without a Machine ID or serial number); a final inspection's id (a document under a
machine template) makes a final inspection the same way, with its own front page (409 when it was
never published): it is named "Final inspection – {its name}" and takes its machine template's
model and picture as they are saved. A machine template's or an assembly instruction's id is a 400. `GET /api/inspections` lists both, each with its `kind` and `templateName`;
read, save, finalise, reopen and delete work the same for both. Insights takes `kind=quality` (and
`check`) on all three of its routes; without it, it counts final inspections only.

Machines (see [Machines](#machines)). `POST /api/machines` with `{ machineName, modelCode,
serialNumber, templateIds, assemblyTemplateIds? }` makes a machine, a not-started copy of each
template (each must be published and of the model: 404, 409 or 400 otherwise; a Machine ID in use
is a 409) and its own copy of each assembly instruction named (published, of the model). A machine's
check is an inspection with `machineRef`: `POST …/start` (no If-Match; `{ date?, participants? }`)
numbers it and fills in its front page, or answers with it when it is started already;
`PUT …/checklist` (`{ sections }`) saves its own checklist and drops the results of rows no longer
in it; `POST …/template-update` (`{ revision, takeTemplate?, removeRows? }`) merges its template's
changes up to that revision (409 when not newer, 404 when it doesn't exist); both need a machine's
check that is not finalised (409). `PUT …/machine` (`{ machineRef }`, null to unlink) links an
inspection to a machine of its model. A machine's check that is not started is in no list, and
can't be saved, finalised or reopened (409). `GET /api/inspections` lists started ones only.
Insights takes `machine` too.

A spot check is started with the same `POST /api/inspections`, with `{ kind: "spot", machineId,
about? }` instead of a template: `kind: "spot"`, the next `SC-` number, in progress at once, its
front page the machine's (404 for a machine that doesn't exist). It is read, saved (`front.about`
and `extraDeviations`: its findings), finalised, reopened and deleted through the inspection
routes; it has no checklist to save or update and can't be moved to another machine (409). In
lists it carries `spot` (`about`, `findings`, the ids of its first four `photos`, `createdAt`,
`createdBy`). The deviation log takes `kind=spot`; Insights does not (400).

The deviation log (see [Deviation log](#deviation-log)) takes `kind` (final when left out),
`status` (`open` when left out, `closed` or `all`), `model`, `machine` (a machine's id: the
deviations of the inspections linked to it), `resp` and `category` (matched
ignoring case; `-` for none) and `q` (words that must all appear). A follow-up is `PUT` as
`{ status: "closed", action?, closedOn?, closedBy? }` (left out: the action as it was, today in
Sweden, the signed-in person's name; an edit keeps an earlier close's date and name) or
`{ status: "open", action? }`, on an inspection in progress or finalised; `key` is a NOK row's
item id or an extra deviation's id, and anything else is a 404. A `503` after a follow-up means
it was stored but the log's table could not be updated: sending the same request again is safe.

What one request may carry is bounded, on the request only (a stored document is read whatever
it holds): a front page's date is in 2000–2099 (on create, save and start, as the filters' dates
are), a name at most 200 characters (a title with its "Final inspection – " or "Quality check – "
prefix is stored with room for it), a checklist at most 500 sections of 2000 rows each, an
inspection at most 500 extra deviations and 50 participants. More is a 400. The assembly action
route answers 404 for any action but `sign`, `unsign` and `update`.

| Method and route                              | Role        | What                                                                                                                                                |
| --------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/me`                                 | inspector   | Name, email and roles of the signed-in user                                                                                                         |
| `GET /api/settings`                           | inspector   | Machine models, location, company name and logo, the pick lists, `ETag`                                                                             |
| `PUT /api/settings`                           | admin       | Save every editable setting (`If-Match`)                                                                                                            |
| `GET /api/users`                              | admin       | The people list (name, email, role, added by/when) and its `ETag`                                                                                   |
| `PUT /api/users`                              | admin       | Save the people list (`If-Match`, or `If-None-Match: *` for the first)                                                                              |
| `GET /api/people`                             | inspector   | Everyone's name by email, to show people by name                                                                                                    |
| `GET /api/templates`                          | inspector   | Every machine template and the documents under them (`kind`, `parentId`): latest revision                                                           |
| `POST /api/templates`                         | contributor | A final inspection, quality check or assembly instruction; admins: a machine template or a general card too                                         |
| `GET /api/templates/{id}`                     | contributor | The draft, its revision history, publish request and `ETag`                                                                                         |
| `PUT /api/templates/{id}`                     | contributor | Save the draft (`If-Match`); a machine template's name, model, picture: admin                                                                       |
| `DELETE /api/templates/{id}`                  | admin       | Delete a document's draft and revisions (`If-Match`); a machine template with its final inspections and quality checks                              |
| `POST /api/templates/import`                  | contributor | New draft from a file: a final inspection, quality check or instruction under a machine template; admins: a template file as a new machine template |
| `POST /api/templates/{id}/publish`            | admin       | Publish the draft as the next revision (`If-Match`, change note)                                                                                    |
| `POST /api/templates/{id}/publish/request`    | contributor | Ask for the draft to be published (`If-Match`, `{ changeNote? }`)                                                                                   |
| `DELETE /api/templates/{id}/publish/request`  | contributor | Withdraw the request, or put away one that was sent back                                                                                            |
| `POST /api/templates/{id}/publish/return`     | admin       | Send a waiting request back (`{ comment }`)                                                                                                         |
| `GET /api/publish-requests`                   | contributor | Every request with its document: waiting first, then sent back                                                                                      |
| `GET /api/publish-requests/summary`           | contributor | `{ waiting }` for the sidebar: an admin's to answer, one's own sent back                                                                            |
| `GET /api/templates/{id}/revisions/{n}`       | inspector   | A published revision (cached by the browser: it never changes)                                                                                      |
| `GET /api/templates/{id}/quality-check-order` | inspector   | The order of a model's quality checks (and its `ETag` once set)                                                                                     |
| `PUT /api/templates/{id}/quality-check-order` | admin       | A new order (`If-Match`, or `If-None-Match: *` the first time)                                                                                      |
| `GET /api/machines`                           | inspector   | Every machine with its checks' and deviations' progress                                                                                             |
| `GET /api/machines?view=dashboard`            | inspector   | The same, with each machine's checks and assembly instructions (dashboard)                                                                          |
| `POST /api/machines`                          | inspector   | New machine with not-started copies of the templates ticked                                                                                         |
| `POST /api/machines/from-inspections`         | admin       | Machines for the inspections without one, and links them                                                                                            |
| `GET /api/machines/{id}`                      | inspector   | One machine, its checks in order (update available, changes) and `ETag`                                                                             |
| `PUT /api/machines/{id}`                      | admin       | Its Machine ID and serial number (`If-Match`), onto its open checks                                                                                 |
| `DELETE /api/machines/{id}`                   | admin       | Delete it, its checks and its assembly instructions with their sign-offs, while no check is started (`If-Match`; 409 after)                         |
| `POST /api/machines/{id}/checks`              | inspector   | Another check, copied from its template's latest published revision                                                                                 |
| `GET /api/machines/{id}/assemblies`           | inspector   | The assembly instructions bound to the machine, each with what is signed                                                                            |
| `POST /api/machines/{id}/assemblies`          | inspector   | Bind a published instruction of the machine's model: the machine's own copy of its latest revision (201)                                            |
| `GET /api/machines/{id}/assemblies/{aid}`     | inspector   | The machine's copy, its sign-offs and the instruction's latest revision                                                                             |
| `DELETE /api/machines/{id}/assemblies/{aid}`  | admin       | Remove it from the machine, with its sign-offs (204)                                                                                                |
| `POST …/assemblies/{aid}/sign`                | inspector   | Sign steps as done (`{ itemIds, initials }`); a step already signed keeps its sign-off                                                              |
| `POST …/assemblies/{aid}/unsign`              | inspector   | Take sign-offs back (`{ itemIds }`): one's own, an admin anyone's (403 otherwise)                                                                   |
| `POST …/assemblies/{aid}/update`              | inspector   | Bring the machine's copy up to the instruction's latest published revision; what is signed stays signed                                             |
| `GET /api/inspections`                        | inspector   | All inspections and quality checks done (`kind`), newest number first                                                                               |
| `POST /api/inspections`                       | inspector   | New inspection, or quality check done, from a template's latest revision                                                                            |
| `POST /api/inspections` (`kind: "spot"`)      | inspector   | New spot check on a machine (`machineId`, `about?`)                                                                                                 |
| `GET /api/inspections/{id}`                   | inspector   | One inspection and its `ETag`                                                                                                                       |
| `PUT /api/inspections/{id}`                   | inspector   | Save front page, results and extra deviations (`If-Match`)                                                                                          |
| `DELETE /api/inspections/{id}`                | admin       | Delete it, its deviation rows, follow-ups and photos (`If-Match`)                                                                                   |
| `POST /api/inspections/{id}/finalise`         | inspector   | Lock it once every row has a status (`If-Match`)                                                                                                    |
| `POST /api/inspections/{id}/reopen`           | admin       | Unlock a finalised inspection (`If-Match`)                                                                                                          |
| `GET /api/inspections/{id}/follow-ups`        | inspector   | Its deviations' follow-ups by key (none yet: an empty map)                                                                                          |
| `PUT /api/inspections/{id}/follow-ups/{key}`  | inspector   | Close, edit or reopen one of its deviations                                                                                                         |
| `POST /api/inspections/{id}/start`            | inspector   | Start a machine's check: its number, front page from the machine                                                                                    |
| `PUT /api/inspections/{id}/checklist`         | admin       | A machine's check's own checklist (`If-Match`)                                                                                                      |
| `POST /api/inspections/{id}/template-update`  | admin       | Merge its template's newer revision into it (`If-Match`, choices)                                                                                   |
| `PUT /api/inspections/{id}/machine`           | admin       | Link it to a machine of its model, or unlink it (`If-Match`)                                                                                        |
| `GET /api/deviations`                         | inspector   | The deviation log for `?kind&status&model&machine&resp&category&q`                                                                                  |
| `GET /api/deviations/photos`                  | inspector   | Its deviations' photos, read from their inspections (same filters)                                                                                  |
| `GET /api/deviations/export.csv`              | inspector   | The same deviations as a CSV file, the Excel log's columns                                                                                          |
| `GET /api/insights`                           | admin       | KPIs for `?kind&from&to&model&check&machine&includeInProgress`                                                                                      |
| `GET /api/insights/export.csv`                | admin       | The deviation rows under the same filters, as a CSV file                                                                                            |
| `GET /api/insights/deviations`                | admin       | The same rows as JSON, for the printed report's deviation list                                                                                      |
| `POST /api/images/upload-url`                 | inspector   | New image id and a 10-minute upload URL for it                                                                                                      |
| `GET /api/images/{id}/url`                    | inspector   | A read URL for an image, valid 1 to 13 hours                                                                                                        |
| `POST /api/images/urls`                       | inspector   | The read URLs of up to 500 images in one call                                                                                                       |
| `POST /api/change-requests`                   | inspector   | Flag a step of an assembly instruction (`{ templateId, itemId, message, machineId? }`) or a row of a quality check being done (`inspectionId`)      |
| `GET /api/change-requests`                    | contributor | Every change request, open ones first                                                                                                               |
| `GET /api/change-requests/summary`            | contributor | `{ open }` for the sidebar                                                                                                                          |
| `POST /api/change-requests/{id}`              | contributor | Mark it fixed (`{ status: "fixed", resolution? }`) or open it again (`{ status: "open" }`)                                                          |
| `DELETE /api/change-requests/{id}`            | admin       | Delete it (204)                                                                                                                                     |

### The switch for Assembly

**Settings → Models, lists & reports → Menu** has **Show Assembly instructions** (admins, saved
with the rest of the settings: `showAssembly`). Off:

- the Assembly group is gone from everyone's menu;
- a machine's page has no Assembly stage or section (its overview is Quality checks and Final
  inspection), and its badge no longer says _In assembly_;
- a new machine is offered, and given, no assembly instructions.

Nothing is deleted: instructions are still written under Templates, found by the search and
opened by their address, and the instructions and sign-offs machines already have are back when
it is switched on again. Settings stored before the switch existed show Assembly.

## Seed data

`npm run dev` runs the seed every time. To run it on its own:

```bash
npm run seed -- --dry-run   # parse and validate the workbook, print a summary, write nothing
npm run seed                # write into local Azurite (it must be running)
```

It is idempotent and never changes what already exists. Containers, the `deviations` table and
`config/settings.json` are created when missing; after that the settings belong to the admins and
the seed leaves them alone. The RigiMill MG template is imported only if none exists yet
(published revision 2, continuing the workbook's "Rev: 2", plus a draft at revision 3); it is
still recognised after an admin moves it to another model. An import that was interrupted
between those two writes is completed on the next run. To start over
locally, stop `npm run dev`, delete `.azurite/` and start it again.

`STORAGE_CONNECTION_STRING` points the seed at another storage account (see
[Deploy to Azure](#deploy-to-azure)). Set it only for that one command, and never `export` it in
the shell you run `npm run dev` from. Unset means local Azurite; set but empty stops the seed,
because it usually means the command that produced it failed.

## Scripts

| Command                                               | What it does                                                                                                        |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                                         | The whole local stack (see above)                                                                                   |
| `npm run build`                                       | `app/dist` (static site) and `api/deploy` (bundled API), as CI deploys them                                         |
| `npm run typecheck`                                   | `tsc` for the root configs and e2e tests, then every workspace                                                      |
| `npm run lint`                                        | ESLint                                                                                                              |
| `npm run format`                                      | Prettier, writing changes (`format:check` only checks)                                                              |
| `npm test`                                            | Vitest unit tests of all workspaces                                                                                 |
| `npm run test:e2e`                                    | Playwright end-to-end tests                                                                                         |
| `npm run seed`                                        | Import the workbook (see above)                                                                                     |
| `npm run assembly:convert -- <sheet.xlsx> [out.json]` | The Excel assembly sheet as an assembly instruction JSON file (see [Assembly instructions](#assembly-instructions)) |
| `npm run check`                                       | typecheck + lint + format:check + test: run it before pushing                                                       |

## Tests

- **Unit tests** (`npm test`): Vitest across `shared`, `api`, `seed` and `app`. The storage tests
  start their own in-memory Azurite on free ports, so nothing else needs to be running. For
  machines: the three-way merge of a machine's checklist with a newer template revision
  (`shared/src/checklistMerge.test.ts`: additions, field changes and conflicts, removals with and
  without results, moves on either side, a row moved on one side and edited on the other, deleted
  on one side and edited on the other, added on both sides at one place, a whole section deleted
  on one side while the other added to it, renames), the machine's status, the Machine ID rules
  and the plan for older inspections (`shared/src/machines.test.ts`); the endpoints
  (`api/src/functions/machines.test.ts`: roles, 404/409/412, copies of the latest published
  revision, start, propagating a Machine ID, the checklist, the update, linking, the one-time
  action, the order of quality checks, Insights' machine filter and the log); and the pages'
  model (`app/src/features/machines`). For the deviation log: the follow-up contract and its defaults, the log's filters and old rows read as
  open (`shared/src/deviationLog.test.ts`); the follow-up and log endpoints
  (`api/src/functions/deviation-log.test.ts`: roles, a key that is no deviation, finalised
  inspections and quality checks, the inspection's version untouched, a follow-up kept across a
  save, a rebuild of the table and a save's sync racing it, delete, the filters, old rows, the
  CSV); and the page's filters, grouping by machine and order (`app/src/features/deviationLog`).
- **End-to-end tests** (`npm run test:e2e`): Playwright with Chromium, against
  <http://localhost:4280>. If nothing is running there, Playwright starts `npm run dev` itself and
  stops it afterwards; locally it reuses a stack you already started. The tests cover the sign-in
  redirect for pages and the API, the anonymous pre-login files (and that an encoded `../` cannot
  reach the app through them), the sign-in link, the inspector and admin navigation (Machines first, where the app opens), the no-access
  page (and Check again), an admin adding themselves and a colleague in Settings (the invitation,
  then the colleague signing in by name without any Static Web Apps role, an edit and a removal
  counting at once), a deep link, signing out and the seed. For the themes: System following the
  browser's setting, Light and Dark kept over a reload and set before the first paint, the tablet
  drawer's control in step with the sidebar's, light paper when printing in the dark theme, the
  anonymous theme script and dark logo, and the sign-in page in the stored or the system theme.
  For the quick Preview: the report with unsaved edits on white sheets while the app is dark, the
  switch to the blank checklist, Escape closing it with the focus back on Preview and nothing
  saved, Close, its Print / Save PDF saving first and printing in a new tab, sheets scaled to a
  tablet's width with the cards packed as on paper, and a template's print preview never printing
  by itself. For the settings (`e2e/settings-lists.spec.ts`, run in order because every save
  changes the settings' one ETag): an admin adding a model and list entries, which inspections
  then offer, and removing them again; Save after someone else saved refused with Reload, and
  leaving with changes asking first; and an inspector's save refused with 403. For templates: the
  list with what each template holds, the Overview without anything to publish, the Final
  inspections tab's list and the final inspection it opens; a template renamed at once, and a
  final inspection's own name, which is published; several final inspections under one template,
  each deleted from its own menu; a file imported on the tab as another final inspection;
  addresses from when a template and its final inspection were one still leading there; autosave
  across a reload, `Enter` and `Backspace` (also held down), undoing a delete, a
  long word at tablet width, dragging a row into another section, the section menu, saving before
  leaving and the tab-close warning, publishing with a change note, two admins in conflict, a lost
  save answer, a save after signing out, a cover photo upload (also leaving while it uploads), a
  new template that needs nothing (no Publish, nothing said to be missing, "None" in the list),
  whose final inspection is started on its tab, where Publish with no section leads to _Add
  section_ and an empty row blocks publishing; a section without rows published, shown in an
  inspection and printed (blank and report); the list shown as cards and remembered; deleting a
  template (asks first, its inspection kept, its revisions gone); the new machine model fields
  (suggested code, a taken code refused); Export JSON, a wrong file explained, and Import JSON
  making a new draft with new ids; and the inspector's read-only view (the API refuses their
  saves, deletes and imports with 403). For quality checks (`e2e/quality-checks.spec.ts`): an
  admin creates one on a machine's Quality checks tab, fills in the front page (the title
  following it), adds a section and two rows from the keyboard with How, references (comma and
  Enter) and time (a decimal comma), opens a row's pictures in a quality check's words, adds a
  picture marked Should look like this, checks the autosaved draft, publishes, and finds it on the
  tab, counted on the machine's card and list row and never listed as a template of its own;
  Export JSON (unsaved changes included, the file name) and Import JSON on the same machine as a
  new draft with fresh ids, a template file refused with its reason; deleting the machine's
  template names its quality check and deletes it too; an inspector sees one read-only (the API
  refuses their reads of the draft and every write with 403); and a machine's new final inspection
  is its machine template's only, while the API starts a quality check (QC- number) from
  it. Doing quality checks (`e2e/quality-check-inspections.spec.ts`): the sidebar's Machines and
  its groups (Assembly, Checks, Setup, Review, Admin; the first three for an inspector); an inspector starts one from Quality checks on a new
  machine (the Machine ID and serial number it needs, Checked by and the date filled in), sees the rows as cards with how and references, opens a row's pictures
  from its button and its picture (Should look like this, More information, Escape), is stopped by
  Finalise while rows lack a status, marks a NOK with comment, severity and responsible and an OK
  with the keyboard, finalises (stored as a quality check, its frozen front page, its deviation row
  of kind quality), finds it read-only after a reload, listed under Quality checks and not under
  Inspections, its inspection address leading to it and its inspection print address leading to
  its own print page; an admin sees it only under Quality checks in Insights (the API's numbers by kind, the
  switch, the quality check menu, the CSV's name and rows, the report's title and deviation list)
  while the final inspection's numbers and report leave it out; and an admin reopens and deletes
  one while an inspector has no Delete and gets 403. For inspections: starting one on a new machine, filled in from it, and
  finding it in the list (and an inspection without a machine leading back to the list as it was
  left); a whole checklist filled in from the keyboard (status keys, moving between
  rows, the comment, the Tab order, Escape, Enter, clearing, Set remaining to OK, the progress) and
  still there after a reload; the Deviation Summary's order and an extra deviation; the deviation table, read straight from Azurite (every column, the
  `finalised` flag, a row deleted when NOK becomes OK); Finalise blocked by a missing row, its
  jump link, the locked page and the API's 409; Reopen refused to an inspector (403) and done by
  an admin; an inspection unchanged after its template publishes a new revision; and two
  inspectors in conflict. Deleting one (`e2e/delete-inspection.spec.ts`): an admin from its page
  (asks first, then it is gone from the list, the deviation table and storage, photo included),
  refused with Reload after someone else saved, and an inspector without the action (the API
  refuses with 403). For deviation photos: a photo added to a deviation, an arrow and a
  label drawn on it with the mouse in the real editor, saved, and after a reload the marks stored
  as fractions, the flattened copy a JPEG of the photo's size that is red along the arrow, shown
  as the thumbnail and on the printed card; at most two photos (then Add goes away, and a paste or
  a drop says why); a photo on an extra deviation, saved with the inspection; a finalised
  inspection's photos in a viewer that never loads the editor's code (Konva); Back with unsaved
  marks asks first (Cancel keeps them, Leave goes), and a transparent PNG flattened on white; an
  editor whose code can't load says so and keeps the page; and in the editor the focus coming
  back after the first opening and staying after the bin, a colour picked while typing a label,
  and a save whose upload hangs stopped with Cancel and then saved. For guides: an admin
  writes one in the template editor (a list without the paper's Comment, Status and Resp
  columns, whose row then shows the two images small with their verdicts, the description under
  it and "3 rows · 1 guide" in its section), with an image pasted while typing the description and one
  dropped on the dialog, one marked up, verdicts and captions, autosaved and the same after a
  reload, and text pasted from Excel kept as text; leaving with the guide editor open asks first;
  an inspection opens it read-only from the row's icon and with `G` (arrow keys, the
  large view zoomed with the buttons, the keys, the wheel and a double-click, `Esc` back to the
  row) and keeps it unchanged after the template publishes a new
  version of it, which a new inspection gets. The smoke test of brief §9: an inspection created
  from the seeded RigiMill MG in the UI, marked from the keyboard, finalised, and its report
  printed from the Print menu. For insights (`e2e/insights.spec.ts`, each test with a model code
  of its own, so other tests' inspections never mix in): the headline numbers, the top
  checkpoints with their shares, the month, severity, section, responsible and category figures,
  in-progress inspections joining in, the CSV download (name, header, rows) and no console errors
  under the Content-Security-Policy; a custom range that ends before it starts; a single month and a month range narrowing the
  numbers, kept in the URL; a month range that ends before it starts; a month without
  inspections; and inspectors refused the page and both endpoints. The deviation report
  (`e2e/insights-report.spec.ts`): previewed from Insights with the deviation list added and
  printed, A4 pages with the footer and the list on pages of its own, a single month stated as the
  month and an empty selection saying so, and admins only. The deviation log
  (`e2e/deviation-log.spec.ts`): one Deviations in the sidebar, for an inspector too, its three
  tabs with their own addresses, the filters following to the other tab and the tab used last
  opened again; a
  quality check's deviation in the quality checks' log only, closed there with an action (today
  and the inspector's name to start with, the inspection's version unchanged), shown closed in
  the log and on the quality check's Deviations tab, which its ID opens at it, and reopened there;
  a deviation just marked closed from a final inspection's Deviations tab (saved first), a
  finalised inspection's followed up through the API and a key that is no deviation refused, and
  the CSV of the closed ones (name, header, row).
- **Roles, publish requests and Compare.** Unit: the role ladder (`shared/src/roles.test.ts`),
  the diff of two versions (`shared/src/templateDiff.test.ts`: rows matched by id, moves, word
  and list differences, pictures), the endpoints (`api/src/functions/publish-requests.test.ts`:
  who may ask, withdraw, send back and sign off, and what a contributor may write) and the
  Compare page's models (`app/src/features/compare`). End to end
  (`e2e/publish-requests.spec.ts`): a contributor edits a draft, has no Publish or Delete (403
  from the API too) and requests publish; an admin sees the count in the sidebar, reviews the
  changes side by side and publishes; a request is sent back with a comment and asked again; two
  revisions are compared; an inspector gets neither the pages nor the API.
- **Machines** (`e2e/machines.spec.ts`, each test with a machine model of its own, deleting its
  machines, templates and checks): an inspector makes a machine with some checks ticked (all
  ticked to start with, Select none / all, the Machine ID required), finds its page with the
  checks not started, gets the final inspection's warning, starts a quality check filled in from
  the machine (its Machine ID and serial number as text, Checked by), finds it in the list and
  starts the final inspection from the start page; an admin edits a machine's checklist (a row
  added, one deleted, one with a result only after asking) without touching the template,
  publishes a newer revision, sees the badge, the preview and updates, keeping the machine's row,
  the removal and the result; links an older inspection by hand (and is offered, then cancels, the
  one-time action); orders a model's quality checks with the keyboard, which a new machine then
  offers in that order; and the API refuses an inspector's checklist, update, link, delete and
  one-time action, while an admin deletes a machine nobody started a check on.
- **The machines' dashboard.** Unit: the progress number, the heat colour's thirds, the last
  activity, quiet and complete machines and the headline numbers
  (`shared/src/machineDashboard.test.ts`); the filters, the four orders, a row's figures and
  "3 d ago" by Swedish calendar days (`app/src/features/machineDashboard/model.test.ts`). API
  (`api/src/functions/machines.test.ts`, `machine-assemblies.test.ts`): the dashboard view with
  the checks in their model's order, their rows and deviations; an instruction's numbers after
  signing, taking back and an update to a newer revision; blobs without metadata, and metadata
  counted against an older copy, read in full and healed; the order instructions were bound in.
  End to end (`e2e/machine-dashboard.spec.ts`, with a machine model of its own): the tab, the
  headline numbers of the machines shown, a machine's percent, bar and colour, the order kept in
  the address, a machine opened with its tasks, checks and open deviation, Previous/Next and the
  arrow keys, Escape and Close returning to the list, a deviation's link and Back returning to
  the opened machine, an inspector reading it; and on a phone the cards, with the opened machine
  no wider than the screen.
- **Spot checks.** Unit (`shared/src/inspections.test.ts`, `machines.test.ts`,
  `machineDashboard.test.ts`): the SC- series read back and ordered newest first, a spot check as
  an inspection without a checklist, its start request, its findings numbered as deviations,
  finalising with nothing found and refused for a finding without a title (and never for the
  front page), its summary; spot checks last among a machine's checks, counted in no stage and
  no percentage, and an open finding keeping a machine from being complete. In the app
  (`app/src/features/spotChecks/model.test.ts`, `print/spot/model.test.ts`, the search's and the
  log tabs' tests): the words of the page and the machine's section, what was looked at kept as
  typed, the printout's header, cards without a section, "2 · 1 open" and its file name, a spot
  check found by its number and by what was looked at. API
  (`api/src/functions/spot-checks.test.ts`): starting one (the machine's front page, the series
  of its own, 404 for no machine, 400 for a bad request without using up a number, 401/403);
  saving what was looked at and the findings as rows of kind `spot`; finalising, locking and an
  admin's reopen; no checklist to edit or update and no move to another machine; the machine's
  list with what it shows, the newest first; the stage and the percentage untouched; the machine
  kept while it has one and an admin's delete with its rows; the log of its own with follow-ups,
  absent from the other two logs; the CSV's "Title" and "Description" and file name; left out of
  Insights. End to end (`e2e/spot-checks.spec.ts`, with a machine model of its own): an inspector
  starts one from the machine's page, adds a finding with a title, a description and a photo
  drawn on, sees it autosaved, is told a finding needs its title, finalises, closes a finding
  where it was found, finds it on the machine's page with its photo and "1 open", in the log's
  Spot checks tab (and not in the final inspections'), on paper and in the search; an admin
  reopens and deletes one, and the addresses of the other kinds lead to it.
- **Icons.** `app/src/homeScreen.test.ts`: the manifest is named after the app, every icon exists
  in the size it claims, all three pages link them, and each has its anonymous route;
  `e2e/auth-shell.spec.ts` fetches the manifest and every icon without a session.
- **Assembly instruction printing.** Unit (`app/src/features/print/assembly/model.test.ts`): the
  revision, "Uncontrolled when printed" and the print date in the control line, the notice and
  the footer; the cover's fields; a draft's marker; every step's content; an extract keeping the
  tasks' numbers, named in the footer and the file name; the task ranges and the `?tasks=`
  parameter. End to end (`e2e/assembly-print.spec.ts`): Print from the reading page printing the
  revision shown (a real PDF: A4, the footer with the revision, "Uncontrolled when printed" and
  "Page X of Y" on every page, the cover, every step with its details and pictures); tasks 1 and
  3 ticked in the preview (the address, the footer and the cover say so, task 2 is gone, 3.1 is
  still 3.1); one task without the cover on a single page that still says what the copy is; the
  editor's Print preview showing the draft marked "DRAFT – NOT PUBLISHED"; a revision's page
  printing that revision; and an inspector getting the latest revision at the same address.
- **Assembly instructions** (`e2e/assembly.spec.ts`; unit: `shared/src/assembly.test.ts`,
  `app/src/features/assembly`): an admin writes an instruction and publishes it and an inspector
  reads it; the Instructions page lists the machines as a list or as cards and a machine opens its
  instructions; a machine's instructions searched by name and by task, the search kept in the
  address; an instruction read across a desktop's window; several files imported at once.
- **Assembly on a machine** (`e2e/machine-assembly.spec.ts`; unit:
  `shared/src/machineAssembly.test.ts`, `api/src/functions/machine-assemblies.test.ts`): an
  instruction bound to a machine and signed off until it is completed; a new machine given its
  model's instruction when it is made.
- **Change requests** (`e2e/change-requests.spec.ts`; unit:
  `api/src/functions/change-requests.test.ts`, `app/src/features/changeRequests/search.test.ts`):
  an inspector flags a step as wrong, and a row of a quality check while doing it; an admin opens
  the step or row and marks it fixed.
- **Take photo** (`e2e/camera.spec.ts`): a row's picture taken with the camera; a camera that is
  not allowed says so.
- **Search** (`e2e/search.spec.ts`; unit: `app/src/features/search/hits.test.ts`,
  `recent.test.ts`): the search leads to an assy's steps, to a step and to a drawing, and offers
  where one left off.
- **Quality check printing** (`e2e/quality-check-print.spec.ts`, each test with a throwaway
  machine and quality check): Preview from a quality check showing the entire report (front page
  with Machine ID, Department and "Rev: 1" and no document number, the summary, the checklist rows
  with how, references and "D-01 · Major", the cards with Action taken, Closed on and Signature, no
  Word export), switched to Only deviations (the header, the cards and All deviations closed) and
  to 4 per page, and Escape back to Preview; the print page reached from the inspection print
  address, without Word export or reference images, printed to PDFs in both modes (A4, the
  quality check's footer and "Page X of Y" on every page, the deviations on pages of their own);
  Print / Save PDF → Only deviations opening the print tab and printing once; a check without
  deviations saying so; and the board sheet (from the Print menu, what is open by responsible
  with the closed one left out, one A4 page, then with its deviation pages, and from Preview).
  `e2e/print.spec.ts` does the same for a final inspection's board sheet.
- **Print tests** (`e2e/print.spec.ts`) print real PDFs with Chromium's `page.pdf` (A4, the
  page's own `@page` rule, background graphics on) and measure them with `pdfjs-dist`: a blank
  checklist of the 90-row RigiMill MG, a finalised report in both deviation layouts (long
  comments, N/A rows, extra deviations, photos with and without a marked-up copy), a report whose
  long texts leave fewer cards on a page, one whose deviation is too tall to share a page of four
  (it gets a page of its own, full width, and no empty page follows), a template preview of the
  90-row checklist, a report with its reference images (also as Firefox and Safari print it, with
  the footer on every appendix page), a front page with very long values (the
  signatures and revision move on together) and refs up to 10.an inside their column, 2 per
  page with long texts (no photo under 50 mm), and a section without checkpoints (its heading and
  one line saying so, blank and report).
  They check that every page is A4, the page count is in a range derived from the layout, page 1
  is the front page, every page has the footer and "Page X of Y" with the right total and nothing
  else in the bottom margin, every row is whole on the one page that has its ref, no section
  title is left without a row after it, no text crosses the right margin, blank rows are at least
  9 mm apart, the blank Deviation Summary is the last page
  with D-01 to D-24, and the report's cards are 2 or 4 to a page, each whole on one page with its
  photos painted there. The reference images: turned on in the toolbar, the page is not ready to
  print until their images are in; the appendix follows the deviations, the images two to a row
  (side by side on one line), captioned with the ref and verdict, every page painting as many
  images as it has captions, and no row heading without its images on its page. The Word export
  is downloaded from the toolbar: its file name, and inside the .docx a table per section with two
  repeating header rows, every checkpoint, the deviation, the reference images with their
  captions, the logo and images embedded, and "Page X of Y" as Word fields in the footer; the
  blank checklist's file has D-01 to D-24. Each PDF and .docx is kept in `test-results/`.

The end-to-end tests sign in by setting the SWA CLI's `StaticWebAppsAuthCookie` directly. Each
test writes its own throwaway templates into the local Azurite (the print tests a copy of the
seeded checklist) and deletes them afterwards with their inspections, deviation rows and photos,
so local edits to the seeded RigiMill MG never break them. The New template and Import JSON tests
need one machine model that has no template yet, and run one after the other; the smoke test uses
the seeded template as it is. The settings and the people list are one shared document each, so
those tests add entries named for their own run and remove them afterwards.

CI (`.github/workflows/azure-static-web-apps.yml`) runs `typecheck`, `lint`, `format:check`, a
Bicep lint, `test` and `build` on every pull request and push to `main`. The end-to-end tests run
in a separate job that does not block deployment yet.

## Project structure

```text
app/      Frontend: Vite, React, TypeScript, Tailwind CSS, React Router, TanStack Query
  public/   staticwebapp.config.json (routes, roles, headers), login.html, forbidden.html,
            theme.js, logos
  src/      app shell, pages, apiFetch (lib/api.ts); theme tokens in src/index.css
api/      Azure Functions (Node v4 model), bundled by esbuild into api/deploy
shared/   zod schemas and types, numbering (3.c, D-01), roles, storage names: used by all others
seed/     Excel import of the RigiMill MG checklist and machine models
infra/    main.bicep: Static Web App and storage account
e2e/      Playwright tests
scripts/  swa-start.mjs: the SWA CLI for npm run dev; local-swa-config.mjs: the SWA config for
          checking the built app locally
```

Branding lives in the colour, spacing, font and radius tokens in `app/src/index.css`. Each colour
has a light value in `@theme` and a dark one in the dark-theme block below it. The pre-login pages
(`app/public/login-assets/auth.css`) mirror a few of both by hand, so change all of them.
`app/public/modig-logo.png` is the official Modig logo and `app/public/favicon.png` is the blue
swoosh cut from it. To change the logo, replace the PNG and keep the file name.
`modig-logo-dark.png` is the same logo with the black wordmark made white, for the dark theme;
replace it together with the logo.

**Icons.** A browser tab shows the swoosh (`favicon.png`, 64 px: the wordmark cannot be read at
16 px). Saved to a phone's home screen (Safari: Share → _Add to Home Screen_; Chrome: ⋮ → _Add to
Home screen_), the shortcut is the whole logo on a white tile, named "Modig": iOS takes
`apple-touch-icon.png` (180 px), Android the icons of `manifest.json` (`icon-192.png`,
`icon-512.png`, and `icon-maskable-512.png` with the logo smaller, inside the circle Android may
crop to). All four are the logo centred on white, 86 % of the tile wide (72 % for the maskable
one); remake them when the logo changes. The manifest says `"display": "browser"`: the shortcut
opens the site in the browser as a bookmark does, so signing in with Microsoft and the print tabs
work as they do there. The pages before sign-in link the same icons, and the files are served
without a session (a browser fetches a manifest and its icons without one). A phone keeps the
icon it saved: after a change, remove the shortcut and add it again.

## Storage layout

One storage account. Each document is a JSON blob, saved with ETag concurrency (`If-Match`): a
save based on an outdated copy gets HTTP 412 and "Someone else changed this – reload to see the
latest version."

```text
templates/{templateId}/draft.json        draft being edited: a machine template, a final
                                         inspection, a quality check or an assembly instruction
                                         (`kind`)
templates/{templateId}/rev-{n}.json      published revisions, never changed
templates/{templateId}/publish-request.json  a contributor's request to publish the draft:
                                         waiting or sent back (gone once answered or withdrawn)
inspections/{inspectionId}.json          with its list row in the blob's metadata (quality
                                         checks done too, kind "quality")
images/{imageId}.jpg                     photos, and flattened copies of marked-up photos
config/settings.json                     machine models, default location, company name and
                                         logo, Responsible and category lists
config/people.json                       who may use the app: email, name, role, added by/when
config/inspection-counter.json           counter for FI-YYYY-NNNN numbers (final inspections)
config/quality-check-counter.json        counter for QC-YYYY-NNNN numbers (quality checks done)
config/spot-check-counter.json           counter for SC-YYYY-NNNN numbers (spot checks)
follow-ups/{inspectionId}.json           its deviations' follow-up: open or closed, the action,
                                         when and by whom (the deviation log)
machines/{machineId}.json                a machine being built: Machine ID, model, serial number
                                         (its checks are inspections naming it, `machineRef`)
config/quality-check-orders/{templateId}.json  the order of a model's quality checks
config/change-requests/{id}.json         a step of an assembly instruction, or a row of a quality
                                         check, flagged as wrong: open or fixed
machine-assemblies/{machineId}/{id}.json an assembly instruction bound to a machine: the machine's
                                         own copy (its numbers in the blob's metadata)
machine-assemblies/{machineId}/{id}.signoffs.json  who signed which of its steps, and when
table deviations                         one row per deviation, the source for KPIs and the
                                         deviation log
```

IDs are 16-character alphanumeric nanoids. Names are defined in `shared/src/storage.ts`.
Documents are read through the shared zod schemas, which drop fields they no longer know: the
`printSettings` and sections' `spareRows` that templates and inspections stored before spare lines
were removed still carry are ignored, and gone after the next save.

Photos never pass through the API. The browser asks `/api/images/upload-url` for a new image id
and a URL that can only write that one blob, valid for 10 minutes, and uploads the scaled-down
JPEG straight to the `images` container. To show it, it asks for a read-only URL: a page asks
for all of its pictures in one call (`POST /api/images/urls`), and an image has the same URL for
everyone for half a day (valid 1 to 13 hours), so the browser keeps the picture it downloaded
instead of fetching it again on every visit. Documents store only image ids: a template's `coverImageId` and its rows' guide images
(see [Guides](#guides)), which inspections share through their copy of the checklist, and an
inspection's `front.photoId` and its deviation photos (see [Deviation photos](#deviation-photos)).
Replacing or removing a photo leaves the old file in storage; deleting an inspection deletes its
deviation photos. Locally the API sets Azurite's blob CORS rule for the dev origins (ports 4280
and 5173) on its first storage call; in Azure the rule comes from the Bicep file.

## Auth model and roles

- Static Web Apps built-in authentication with Microsoft Entra ID (`/.auth/login/aad`). There are
  no passwords. Other providers (GitHub, X) are switched off.
- Three roles, each including everything the one before it may do (`ROLES` and `hasRole` in
  `shared/src/roles.ts`):
  - **`inspector`** makes machines, adds and starts their checks, fills in inspections and
    quality checks, follows up their deviations in the deviation log, and flags a step or row
    that is wrong.
  - **`contributor`** also writes the documents: makes and edits the drafts of assembly
    instructions, quality checks and final inspection checklists (pictures included), imports a
    final inspection, quality check or instruction file under a machine template, sees the change
    requests and marks them fixed, and
    compares versions. A contributor never publishes: **Request publish** asks an admin, see
    [Contributors, publish requests and Compare](#contributors-publish-requests-and-compare).
  - **`admin`** also publishes (directly, or by signing off a request) and sends requests back,
    adds people and gives them any role, deletes templates, documents, change requests, machines
    and inspections, makes machine templates and machine models and changes a template's name,
    model and picture, sets the order of quality checks, changes a machine's Machine ID and
    serial number, edits a machine's own checklist and updates it to a newer template, links and
    unlinks inspections and machines, reopens inspections, sees insights and changes settings.
- **Who has which role is decided by the API.** A person's role and the name shown for them come
  from the people list (`config/people.json`), which admins manage in Settings → Users & access.
  The list is matched on the sign-in's email (lowercased). Someone not on the list keeps the role
  of their Static Web Apps role invitation, if they have one (written in lowercase), so access
  granted the old way keeps working. Their name is then made from their email. A role on the list
  replaces the invited one.
- `app/public/staticwebapp.config.json` only asks for a signed-in user (`authenticated`) for the
  app and `/api/*`: people on the list have no Static Web Apps role. Every function checks the
  role itself (`endpoint({ role })` in `api/src/lib/http.ts`), and a sign-in without any role gets
  `403` with "You don't have access to Modig Production yet. Ask an admin to add your email in
  Settings.". The app bundle (no data) can be
  loaded by any signed-in Microsoft account. The only anonymous paths are `/login.html`,
  `/forbidden.html`, `/login-assets/auth.js`, `/login-assets/auth.css`, `/theme.js`, the two
  logos, the favicon, the home screen icons and `/manifest.json`, each with its own exact route: an anonymous wildcard such as
  `/login-assets/*` can be escaped with an encoded `../`. Without a session you are redirected to
  `/login.html`.
- The pre-login pages and the app ask `/api/me`. With a role you go into the app; without one you
  get the no-access page, with your email, your account ID and "Check again".
- A change in Settings counts straight away, with no new sign-in. On a Functions instance other
  than the one that saved it, it can take up to 5 seconds (each instance caches the list that
  long). A changed invitation role still applies only from the next sign-in. The app itself reads
  the person's role once per visit, so its menus follow at their next page load.
- **What is trusted:** the sign-in's email (`userDetails`) from Static Web Apps' Microsoft
  sign-in. Microsoft sets it from the account: the UPN for work and school accounts (on a domain
  the tenant has verified), and the account's email for personal Microsoft accounts (verified when
  the account is created). Only Microsoft (`aad`) sign-ins are matched against the list.
- Users are identified by their lowercased email. Documents store emails (`updatedBy`,
  `finalisedBy`, …) and the app shows names from `GET /api/people`. Someone removed from the list
  is shown by email again.

## Deploy to Azure

Everything Azure needs is in `infra/main.bicep`: a **Static Web App (Free)** that hosts the app and
its managed Functions API, and one **storage account** (Standard_LRS) with the private blob
containers `templates`, `inspections`, `images`, `config`, `follow-ups`, `machines` and
`machine-assemblies`, the table `deviations`, 7-day soft
delete and blob CORS for the browser's SAS uploads. The deployment also writes the
`STORAGE_CONNECTION_STRING` app setting, so there is nothing to set by hand. GitHub Actions
(`.github/workflows/azure-static-web-apps.yml`) builds and deploys every push to `main`.

Pull requests are checked but get **no preview environment**: previews would use the production
app settings, i.e. a public preview URL with read/write access to the real inspection data.

### Prerequisites

- [Azure CLI](https://learn.microsoft.com/cli/azure/install-azure-cli) with Bicep
  (`az bicep upgrade`), signed in with Owner or Contributor rights on the subscription:
  `az login`, then `az account set --subscription "<subscription name or id>"`.
- [GitHub CLI](https://cli.github.com/), signed in (`gh auth login`), run from your clone of this
  repository.
- Node 22 and `npm ci --ignore-scripts` done in the clone, for the one-time seed
  (`--ignore-scripts` skips the 1.3 GB Functions Core Tools download, which the seed doesn't need).

The commands below are for bash (Linux, macOS, WSL or Azure Cloud Shell). Run them all in one
terminal: the later steps use the variables `RG`, `SWA`, `STORAGE` and `SWA_URL` from step 1, and
stop with a message if one is missing.

### 1. Create the resource group and deploy the infrastructure

The storage account takes the resource group's region, so the inspection data is stored in
Sweden (the API that reads and writes it runs with the Static Web App in West Europe). Static Web
Apps is offered only in a few regions (not Sweden); `westeurope` is the closest and the default.
To see where it is offered today:

```bash
az provider show --namespace Microsoft.Web \
  --query "resourceTypes[?resourceType=='staticSites'].locations | [0]" --output tsv
```

```bash
RG=rg-modig-final-inspection
az group create --name "$RG" --location swedencentral

az deployment group create --resource-group "$RG" --name modig-final-inspection \
  --template-file infra/main.bicep --parameters swaLocation=westeurope

# Outputs (names and URL only, no secrets)
az deployment group show --resource-group "$RG" --name modig-final-inspection \
  --query properties.outputs
SWA=$(az deployment group show --resource-group "$RG" --name modig-final-inspection \
  --query properties.outputs.swaName.value --output tsv)
STORAGE=$(az deployment group show --resource-group "$RG" --name modig-final-inspection \
  --query properties.outputs.storageAccountName.value --output tsv)
SWA_URL=$(az deployment group show --resource-group "$RG" --name modig-final-inspection \
  --query properties.outputs.swaUrl.value --output tsv)
echo "$SWA_URL"
```

Other parameters (all optional): `location`, `storageAccountName` (globally unique; defaults to
`stmodigfi` + a hash of the resource group), `swaName`, `devOrigins` (extra blob CORS origins
besides the deployed site; none by default), `appInsightsConnectionString` (see below) and `tags`.

Re-running the deployment is safe as long as you pass the same parameters each time, so keep your
overrides with the command. An omitted or changed `storageAccountName` or `swaName` creates a new,
empty resource and points the app at it; an omitted `devOrigins`, `tags` or
`appInsightsConnectionString` reverts to the default.

> **App settings are owned by the Bicep file.** Each deployment replaces _all_ app settings of the
> Static Web App, so a setting added in the portal disappears on the next run. Add new settings to
> `infra/main.bicep` instead.

**API logs (optional).** Managed Functions write their logs only to Application Insights, so
without it an API error is not recorded anywhere you can read. To turn logging on, create an
Application Insights resource (billed by data ingested, with a monthly free allowance) and pass
its connection string on every deployment:
`--parameters appInsightsConnectionString="<connection string>"`. Don't use the portal's _Enable
Application Insights_ switch: the setting it adds is removed by the next deployment.

### 2. Give GitHub the deployment token

The token goes straight from Azure into the repository secret, without being printed:

```bash
: "${RG:?run step 1 in this shell first}" "${SWA:?run step 1 in this shell first}" &&
  az staticwebapp secrets list --name "$SWA" --resource-group "$RG" \
    --query properties.apiKey --output tsv \
  | gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN
```

Until this secret exists the workflow still runs all checks and skips the deploy job (with a
notice), so a fresh clone or fork stays green.

### 3. First deploy

Push to `main`, or start the workflow by hand and follow it:

```bash
gh workflow run azure-static-web-apps.yml --ref main
gh run watch
```

The workflow type-checks, lints, tests and builds, then uploads the prebuilt site (`app/dist`) and
API (`api/deploy`). The Azure build service is skipped on purpose: it cannot resolve the npm
workspace package `@modig/shared`.

### 4. Seed production storage (once)

Imports the RigiMill MG template and the machine models from `seed/Final_Inspection_rev_2.xlsm`.
It only creates what is missing and never changes existing data, so running it twice does no
harm. The connection string goes straight into the command's environment and is not printed. If
`az` fails, the seed stops instead of falling back to local storage:

```bash
: "${RG:?run step 1 in this shell first}" "${STORAGE:?run step 1 in this shell first}" &&
  STORAGE_CONNECTION_STRING="$(az storage account show-connection-string \
    --name "$STORAGE" --resource-group "$RG" --query connectionString --output tsv)" \
  npm run seed
```

Add `-- --dry-run` to parse and validate the workbook without writing anything.

### 5. Invite users

Anyone with a Microsoft account can _sign in_, but only people the API gives a role get into the
app: `inspector`, `contributor` or `admin`, each including everything the one before it can do.

**The first admin** needs a Static Web Apps role invitation once, because the people list starts
empty:

```bash
: "${RG:?run step 1 first}" "${SWA:?run step 1 first}" "${SWA_URL:?run step 1 first}" &&
SWA_HOST=${SWA_URL#https://} &&
az staticwebapp users invite --name "$SWA" --resource-group "$RG" \
  --authentication-provider AAD --user-details anna.andersson@example.com \
  --roles admin --domain "$SWA_HOST" --invitation-expiration-in-hours 168 \
  --query invitationUrl --output tsv
```

(or in the portal: Static Web App → _Settings_ → _Role management_ → _Invite_, provider
_Microsoft Entra ID_, role `admin` in lowercase). They open the link and sign in with that
account. The link expires after at most 168 hours (7 days); send a new one if it lapses.

**Everyone else** is added in the app. In Settings → Users & access, the first admin selects
**Add yourself** (the list always needs an admin), then **Add person** for each colleague: name,
the email of their Microsoft account (usually their work email), and a role. The app sends no
email. It shows an invitation with the app's address and "sign in with your Microsoft account"
followed by their email, with **Copy invitation** and **Open in email**. Names and roles can be
changed and people removed in the same place. Changes count straight away, with no new sign-in.
There is no 25-user cap: that limit applies only to Static Web Apps invitations.

**Invited earlier through Role management?** Those people keep their access with the invited
role. Add them in Settings to set their name; their role there then counts instead. Removing
someone in Settings does not remove their invitation: remove that in _Role management_ (or
`az staticwebapp users update … --roles ""`) to take that access away too.

**Still "You don't have access yet"?** The page shows the email they are signed in with. Check
that this exact email is on the list in Settings, then have them select **Check again**. If
Microsoft signed them in with a different account (a personal account instead of the work one,
say), they sign out and use the account that was added. For someone relying on an old
invitation, the page also shows the **Account ID**, to compare with the `UserId` column of
`az staticwebapp users list`.

If the app itself is refused while the API lets the sign-in in, the page says **The server
refused a request** instead, with the request, its status, the time and the account ID. Send that
screen to whoever maintains the app.

### 6. Check the lock after each deploy

Anonymous requests must never reach the app or the API:

```bash
: "${SWA_URL:?run step 1 in this shell first}" &&
for path in / /templates /login.html /api/me /.auth/login/github /login-assets/..%2findex.html; do
  printf '%-30s ' "$path"
  curl --silent --path-as-is --output /dev/null \
    --write-out '%{http_code} %{redirect_url}\n' "$SWA_URL$path"
done
```

Expected:

```text
/                              302 https://<host>/login.html
/templates                     302 https://<host>/login.html
/login.html                    200
/api/me                        302 https://<host>/login.html
/.auth/login/github            404
/login-assets/..%2findex.html  302 https://<host>/login.html
```

Two lines allow some leeway. `/.auth/login/github` may also answer 200 without a redirect if
Azure serves its navigation fallback there; only a 302 to github.com means the provider block is
broken. `/login-assets/..%2findex.html` may also be refused with 400 or 404; only a 200 means the
app can be reached without signing in.

Then sign in through the site with an account that is on the people list (or invited) and with
one that is neither. The latter must land on the "You don't have access yet" page.

### Rotating secrets

Deployment token (the old one stops working at once):

```bash
: "${RG:?run step 1 in this shell first}" "${SWA:?run step 1 in this shell first}" &&
  az staticwebapp secrets reset-api-key --name "$SWA" --resource-group "$RG" --output none &&
  az staticwebapp secrets list --name "$SWA" --resource-group "$RG" \
    --query properties.apiKey --output tsv \
  | gh secret set AZURE_STATIC_WEB_APPS_API_TOKEN
```

Storage account key: the app setting is built from `key1` at deployment time, so renew it and
re-run the deployment right away (the API fails until the new setting is in place). Use the same
`--parameters` as in step 1; the command below shows the defaults:

```bash
: "${RG:?run step 1 in this shell first}" "${STORAGE:?run step 1 in this shell first}" &&
  # --output none: the command otherwise prints the new keys
  az storage account keys renew --account-name "$STORAGE" --resource-group "$RG" --key key1 \
    --output none &&
  az deployment group create --resource-group "$RG" --name modig-final-inspection \
    --template-file infra/main.bicep --parameters swaLocation=westeurope # + step-1 overrides
```

## Estimated monthly cost

Azure list prices in SEK, excluding VAT, as of October 2026; storage in Sweden Central, the API in
West Europe. Usage assumes ~1 GB stored (mostly photos, including 7 days of soft-deleted
overwrites), ~10 000 blob write/list operations and ~50 000 reads per month.

| Item                                                | Price                            | Per month   |
| --------------------------------------------------- | -------------------------------- | ----------- |
| Static Web App, Free plan (hosting, API, auth, TLS) | 0                                | 0 SEK       |
| Blob storage, Hot LRS: 1 GB                         | 0.1834 SEK/GB                    | 0.18 SEK    |
| Blob write/list operations: 10 000                  | 0.4984 SEK/10 000                | 0.50 SEK    |
| Blob reads: 50 000                                  | 0.0399 SEK/10 000                | 0.20 SEK    |
| Table storage (deviations): < 0.01 GB, < 10 000 ops | 0.4485 SEK/GB, 0.0036 SEK/10 000 | < 0.01 SEK  |
| Data transfer out (first 100 GB free)               | 0                                | 0 SEK       |
| Inter-region transfer, storage → API: < 0.5 GB JSON | 0.1993 SEK/GB                    | < 0.1 SEK   |
| **Total**                                           |                                  | **≈ 1 SEK** |

That is far below the 50 SEK/month target: even ten times the usage (10 GB, 100 000 writes,
500 000 reads) comes to about 9 SEK. Add 25 % VAT if it is not reclaimed. No resource has a fixed
monthly fee, so the cost only grows with stored data and traffic.

## Assembly instructions

An assembly instruction is the build of a machine model written as **tasks** of **steps**
("Task 1 → 1.3 Mount Base tend 80065 & 82053"). A model may have several ("HHV-3 24-Tools
scheme"). It replaces the Excel assembly sheet's instruction columns. Signing the steps off on one
machine (who and when) is under [Assembly on a machine](#assembly-on-a-machine); the sheet's status
and actual time are not recorded.

- **Reading** (`/assembly`, everyone): the machines that have published instructions, laid out as
  the Templates page: a **List** (the machine, its model, its instructions by name, their steps
  and time together, the last edit) or **Cards** with the machines' pictures; the choice is
  remembered and is the same one as on the Templates page. A machine goes by its machine
  template's name and picture (a model without a template by its model's name). It opens the
  machine's instructions (`/assembly/models/{modelCode}`): a list by name, a row each, made for a
  machine with thirty of them. A row has the instruction's name with its tasks on one line under
  it, its revision, how many tasks and steps, the time and the last edit. The **search box** over
  the list takes part of a name or of a task, several words in any order ("gantry rails"): the
  words are marked where they are found, a row found by a task names that task, and the ones
  found by name come first. With one row left, `Enter` opens it. The search is kept in the address
  (`?q=`), so coming back from an instruction finds the list as it was left. (A step, a part
  number or a document is found inside an instruction, or with **Search** in the sidebar.) Contributors
  and admins go on from there to where the instructions are written (**Write or edit in
  Templates**, **Edit**). An instruction's breadcrumbs lead back
  the same way. One opens as
  its tasks with each step a card: its pictures (a click shows them large), what to do, the
  instructions, department and time, the bolts as a table, the part numbers and assy, and its
  documents. A web address opens in a new tab; a path on the file server (`\\SRV102\…`) is
  shown with **Copy path**, since a browser may not open it from a web page. The search box looks
  in everything of a step (text, part numbers, bolts, assy, documents); the department chips show
  one department's steps.
- **Printing** (everyone): **Print** on an instruction (and on any of its revisions) opens the
  print preview of that revision; **Print preview** in the editor shows the draft as it would
  print, marked "DRAFT – NOT PUBLISHED". See
  [Printing an assembly instruction](#printing-an-assembly-instruction).
- **Writing** (contributors and admins; an admin publishes): on the machine template's **Assembly**
  tab (Templates → the model → Assembly, `/templates/{id}/assembly`), where **New instruction**
  makes one and a row opens its editor (`/templates/{id}/assembly/{instructionId}`); **Edit** on the
  reading page leads there. Tasks fold to their headers (an instruction
  of more than 40 steps opens folded). `Enter` in a task's title starts its steps and `Enter` in a
  step adds the next. A step's **Details** hold its department (picked from the Responsible list in Settings), time (minutes; "1,5 h" is read
  too), assy, part numbers, bolts and documents. Bolts and documents are typed or pasted a line
  each: `8 pcs MC6S M8x25`, and a link or a path, optionally `Name | path`. Pictures are added and
  marked up as in a quality check. Undo, drag and drop, autosave, Publish and the revision history
  are the template editor's.
- **JSON** (`modig-final-inspection/assembly-instruction`, version 1): **Export JSON** in the
  editor's ⋯ menu; **Import JSON** on a machine template's Assembly tab takes one file or many, lists
  each with its name to change, and makes a new draft of each for that template's machine model.
  Files can be written by hand or by a script: no ids, a bolt as text or as
  `{ quantity, designation }`, a document as text or as `{ label, target }`. See
  [`seed/examples/assembly-instruction.json`](seed/examples/assembly-instruction.json). Pictures
  are referenced by id and come along only within the same installation.
- **From the Excel sheet:**

  ```bash
  npm run assembly:convert -- HHV_assembly.xlsx HHV-3.json --model HHV3 --model-name "HHV 3"
  ```

  reads the sheet with the "Working steps" column: a row with only "Arbetsmoment" filled starts a
  task; the bolt list is the note on the "List of bolts" cell; documents are the links of
  "Instructions" and "Assy drawings" as server paths; "Comments" become the step's instructions
  (`--no-comments` leaves them out). A Department that is none of the departments (a supplier's
  name) becomes "External company", with the supplier named in the step's instructions. The
  sign-off columns and the Swedish text are left behind.

## Assembly on a machine

- **A new machine** is made in three numbered steps: its model, its Machine ID and serial number,
  and what it gets, grouped as the build goes: assembly instructions, quality checks, final
  inspection, all ticked to start with. A model needs only something published (an assembly
  instruction is enough) to be offered.
- **A machine's page** opens with its build at a glance: Assembly, Quality checks and Final
  inspection, each saying how far it has come (green when done) and jumping to its section. Each
  section has its own add button, shown when the model has something published to add.
- **Binding:** a machine's page has an **Assembly** section. **Add instruction** offers the
  published assembly instructions of the machine's model; the machine gets its own copy of the
  latest revision. A machine has each instruction once. Admins remove one (with its sign-offs)
  from its ⋯ menu.
- **Signing:** the instruction opens as it is read, with **Sign as done** on every step and a
  small initials field next to it. The field starts as the initials last signed with on the device
  (the signed-in user's at first; one to five letters or digits) and can be overtyped for that
  sign-off, as when several people share one login or tablet; `Enter` in it signs. The initials
  signed with become the ones offered next, and **Signing as** at the top shows them. A signed step turns green and shows "Done · SA" with
  the date and time; the tooltip names the account it was signed from. **Sign the whole task**
  signs a task's remaining steps after asking. A task with every step signed is green and says
  Completed, in the list of tasks too; the bar at the top fills, and the whole instruction says
  Completed when everything is signed. "Only steps not signed yet" hides what is done.
- **Taking back:** **Undo** on a signed step, for the one who signed it; an admin can take back
  anyone's.
- **Several people at once:** each sign-off is merged on the server, so people signing on
  different screens never overwrite each other; an open page shows the others' sign-offs within
  20 seconds. A step two people sign keeps the first sign-off.
- **A newer revision:** when the instruction is published again, the machine's page and the
  instruction say so, and **Update to Rev N** brings the changes to that machine. What is signed
  stays signed.
