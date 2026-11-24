---
name: merge-request
description: Use when creating, rewriting, OR reviewing a GitLab Merge Request in the Gramax product repo (`gramax/` → `gitlab.ics-it.ru/ics/doc-reader`). Triggers on "mr", "напиши описание MR", "опиши MR", "создай MR", "мерж реквест", "ревью MR", "проверь MR", "посмотри MR", "review MR", "review merge request", "code review for MR", "write MR description", "draft MR", "create merge request", "скинь на стенд", "выложи на стенд", "покажи на стенде", "отправь Мачулину", "show on the stand". Also pre-empts generic `/requesting-code-review`, `/code-review`, `/review` flows when target is a Gramax GitLab MR — team-convention checks (description, board link, `## Notes`) must run BEFORE code review.
---

# Gramax MR Description

## Core principle

**First a short description with a link to the task. Then a subheading with important notes. That's it.**

No title in shape + description + link + (if there are notes) explanation → MR review **does not pass** (hard block, see *Reviewer checklist*).
If you see no merge-blocking issues you can approve MR.

**Fix-MR is the link exception.** Bugfix: a task link is optional. Description + (optionally) a link to the bug source is enough: GitHub issue (`https://github.com/gram-ax/gramax/issues/...`), YouTrack (`https://support.ics-it.ru/issue/...`), Bugsnag (`https://app.bugsnag.com/...`). The description itself must clearly show the cause + fix — without it we don't accept the MR even for a fix.

## Auth & attribution

Writes to GitLab (creating/editing MRs, comments, API calls) use whatever token the environment provides — no prescription. The concrete commands (create/update MR, regular + inline comments, diverged-commits check) live in **[REFERENCE.md](REFERENCE.md)**.

**Exception — replies to MR/review comments always post as the bot** (bot token `GITLAB_CLAUDE_ACCESS_TOKEN`; on a dev machine that has both tokens, force it). Applies to answering review threads, resolving/pushing back on discussions, and any comment that responds to someone. New top-level MR content still follows the no-prescription rule above.

Because the comment is bot-authored, credit the human who triggered the run — append the initiator line to the comment body (personal token `GITLAB_ACCESS_TOKEN` / CI `GITLAB_USER_*`, cached, minimal output):

```sh
.claude/scripts/gitlab-initiator
# → Co-Authored-By: Pavel Smirnov <pavel.smirnov@ics-it.ru>
```

Ready-to-paste line. Subcommands: `nameemail`, `name`, `email`, `username`, `json`; `--refresh` clears the cache.

## Structure

MR description:

1. **Description** — a short lead paragraph, no heading, **in Russian** (title in English — see *Style rules*). What the user gets (US/Bug/Docs) or why we change it (Tech/Research/Epic/Fix). Right there/next — a link to the task in Gramax Board (`https://app.gram.ax/...`) or YouTrack (`https://support.ics-it.ru/issue/...`). Several tasks — a list of links (typical for ML/SOP/INT, whose tasks live in YouTrack). **Fix-MR without a task**: link is optional — GitHub issue / YouTrack / Bugsnag are allowed, or none if the fix is self-describing.
2. **`## Notes`** — non-obvious places: a non-standard solution, a subtlety, a workaround, an implicit dependency. Only what's hard for a reviewer/future-you to infer from the diff. None of that — omit the section.
3. **Product agreement** — a US, an epic, or a change users see (texts, UI, behaviour): the line `- [ ] Согласовано с продактом` right after the lead. It is criterion 3 of the automerge: the bot merges such an MR only with the line ticked. **Only the author ticks it, in GitLab, after the product agreed.** Claude writes the line unticked and never ticks it — not in a description it writes for a person, not in an edit, not in its own MR.

`## What` is **not written** — the description replaces the heading.

## Optional sections

Add only if meaningful, after *Notes*:

- `## Architecture` — **required when the MR changes architecture** (new module/service/layer, moved responsibility, changed data flow, new interaction between components). A Mermaid diagram of the resulting shape — GitLab renders ` ```mermaid ` blocks natively. For a restructure show before/after (two diagrams or one with the removed path struck out). No architecture change — no section.
- `## Tests` — what you ran locally (unit/integration/Rust/E2E).
- `## Test plan` — checklist for the reviewer/QA.
- `## Tech` — architecture/implementation details. Tech/Research/Epic only.
- `## Screenshots` — before/after for UI.

## Title

**Title = the name of the work + what the MR actually does.** In English, one line:

```
<name of the work>: <what changes, in plain words>
```

Neither half works alone. `Canonical layout for the Markdown Gramax saves` doesn't say which work it belongs to; `us/xml-formatter-layout` doesn't say what changed. The name of the work is what the MR is *filed under*, the rest is what it *does* — a title missing either half makes even its own author ask what this MR is about.

- **The name of the work is the branch name by default**: branch `us/desktop-context-menu` → title starts with `us/desktop-context-menu`. Keep the prefix (`us/`, `fix/`, `feat/`, `epic/`, `tech/`).
- **Two other spellings the team uses are just as good — never "fix" them:**
  - a space after the prefix: `us/ block-toolbar: …`, `fix/ last-visited-fallback: …`;
  - the slug of the epic or user story instead of the full branch name, when that is the work the MR delivers: branch `us/workspace-tools-fragments-templates`, which carries the whole `workspace-tools` epic → `us/ workspace-tools: …`.

  The test is the reader, not a string comparison with the branch: can they tell from the first half which work this is? If yes, the title stands as its author wrote it.
- **After the colon — lowercase**: `us/xml-formatter-layout: canonical layout for markdown`, not `… : Canonical layout …`. No trailing period.
- **Epic work — the epic code lives in the branch**, and therefore in the title: the YouTrack code when the epic is tracked there (`MP-16201`, `ML-855`), otherwise the board epic slug (`git-perf`, `parsing-md`). A branch that doesn't name its epic is a branch-naming mistake — rename the branch, don't patch it up in the title.
- **A step in a series inside one epic** — the position goes right after the branch name, in parentheses: `epic/git-perf (4/4): …`.
- **The second half is a phrase a person would say out loud**, not a list of files and functions. Same bar as the description: the essence of the change, not its mechanics.
- GitLab's own `Draft:` prefix is not part of the title — it comes and goes with the draft state.

| Branch | Title |
|---|---|
| `us/desktop-context-menu` | `us/desktop-context-menu: copy media from desktop context menu` |
| `us/xml-formatter-layout` | `us/xml-formatter-layout: canonical layout for markdown` |
| `us/MP-16201-ges-cloud-repos-settings` | `us/MP-16201-ges-cloud-repos-settings: repository settings in Cloud` |
| `fix/watcher-rescan` | `fix/watcher-rescan: report watcher event drops instead of swallowing them` |
| `us/workspace-tools-fragments-templates` | `us/ workspace-tools: core fixes and fragments and templates shared across a workspace` |
| `epic/git-perf`, 4th of 4 | `epic/git-perf (4/4): put back what an interrupted operation stashed` |

## Style rules

- **Language: title in English, body in Russian.** The description, `## Notes`, and all other sections are written in Russian. The title's shape — see *Title* above.
- **Terms are not translated.** Class names, commands, flags, and domain terms stay in English (watcher, frontmatter, live-reload, merge — as-is). RU+EN суржик is fine and expected — clarity beats language purity.
- **The whole point of the description is to make the essence of the change easy to grasp.** Optimize for the reader: what changed and why, in plain words. If a sentence doesn't help understanding — cut it.
- US-MR: description is about the user. No class names, paths, or flags.
- Tech/Research/Epic-MR: technical details allowed in the description + *Notes*.
- One meaning per MR. Several features — split the MR.
- Task link — bare URL or markdown link, required in the description. **Exception — Fix-MR**: link is optional (see *Core principle*).

## Template — US

```markdown
<Коротко по-русски. Что пользователь теперь может делать/видеть.>
Task: <https://app.gram.ax/...>

## Notes
<Только сложные/нетипичные места в коде. Нет таких — убрать секцию.>
```

## Template — Tech

```markdown
<Что меняется и зачем, по-русски. Смысл для разработчика.>
Task: <https://app.gram.ax/...>

## Notes
<Сложные места, workarounds, неявные зависимости. Опционально.>
```

## Template — Fix

Bugfix not tied to a board task. Link is optional.

```markdown
<Коротко по-русски: симптом + причина + что делает фикс.>
<Опционально дальше: ссылка на источник бага.>
Issue: <https://github.com/gram-ax/gramax/issues/...>
<or> YouTrack: <https://support.ics-it.ru/issue/...>
<or> Bugsnag: <https://app.bugsnag.com/...>

## Notes
<Complex/atypical places. None — remove the section.>
```

## Template — YouTrack (several tasks)

Tasks live in YouTrack (ML/SOP/INT/MOD/...) and the MR closes several related tickets:

```markdown
<Коротко по-русски. Что меняется суммарно по всем задачам.>

Tasks:
- https://support.ics-it.ru/issue/ML-794
- https://support.ics-it.ru/issue/ML-797
- https://support.ics-it.ru/issue/ML-801

## Notes
<Optional>
```

Summarizing a YouTrack task (checking the diff matches the task) — skill `youtrack`: `bun .claude/skills/youtrack/scripts/youtrack.ts show --id ML-794`.

## Workflow

1. Find the task — ask for the link if missing. **No link, no MR.** Exception: Fix-MR — ask for a link to the bug source (GitHub/YouTrack/Bugsnag); no source → a self-describing description is enough.
2. Type (`US | Tech | Bug | Fix | Epic | Research | Docs`) — pick the template.
3. Title — **name of the work + what the MR does** (see *Title*). Description — **in Russian** (see *Style rules*). US → user outcome. Tech → cause + result for a developer.
4. Read the code: non-trivial places? List them in *Notes*. None — remove the section. Architecture changed → add `## Architecture` with a Mermaid diagram (see *Optional sections*).
5. Create/edit the MR — commands in [REFERENCE.md](REFERENCE.md) → *Create / update MR*. Target: `Bug`/`Fix` → the current `release/*` branch, everything else → `develop`, unless the person named a branch.
6. Pushing to it — only after *Green locally before pushing* below.
   `review-ai` is manual in stage `ai`: when the author asks for CI review, play it in the existing MR pipeline on the current SHA, without supplying job or pipeline variables ([REFERENCE.md](REFERENCE.md) → *Run AI review*). Do not create another pipeline to run one job. A successful test pipeline does not replace the review verdict. After the review artifact is uploaded, retry `merge-gate` in that pipeline; in `shadow` the service only reads the result and never starts CI. A new author commit needs a new review.
7. Hand it over for review — pipeline green, branch current, then assignee `stanislav` (and drop `Draft:` if it is there) — see *Handover for review*.
8. UI someone has to judge on the stand — see *Show an iteration on the stand*.
9. Someone else's MR — follow *Review workflow* below.

## Green locally before pushing (hard block)

A non-draft MR is a claim that the branch is ready for someone else's time. Pushing to one on the
hope that CI will say what you broke spends half an hour of pipeline and a reviewer's attention on a
red build you could have seen in seconds.

**Before every push to a non-draft MR, run the checks that cover the change and get them green.**

```bash
cd gramax
bun run tsc --incremental false                      # the first thing CI's `tests` job does
bun run lint:ref                                     # the biome gate, warnings included (MR into release/*: see the biome skill)
BRANCH=develop bun ./scripts/run-tests.ts unit --testPathPattern '<what you touched>'
```

- `BRANCH=develop` is not optional: without it a local unit run takes the native path and dies on a
  stale `gramax-core.node`.
- `lint:ref`, not a bare `biome check` — the gate fails on warnings a plain run never prints, and it
  judges every touched file whole.
- A change whose only cover is e2e: run at least the affected spec —
  `cd e2e-pw && bun run web:build && bun run web:start`, then
  `bunx playwright test --project=web <file>.spec.ts`. In a worktree pass its own port:
  `GX_E2E_WEB_PORT=<10000 + 10*N>`. If you skip it, say so out loud instead of letting green unit
  tests imply the UI was exercised.

If the checks cannot run, or you choose not to wait for them, **do not push to the non-draft MR** —
keep the work local, or push while the MR is a draft, and say why. A draft is parking, not a way
to let CI test for you: it gets no pipeline at all (see *Handover for review*). The order is
local green → push to the ready MR → CI green → assignee.

When a job does go red, separate the causes before reporting: infrastructure is not your change
(`prepare environment`, `Insufficient cpu`), `N flaky` with `0 failed` is not a failure, and a test
that fails the same way on the target branch is not yours — check it there before diagnosing.

## Handover for review («назначить на ревью»)

«On review» means exactly two things here: the MR is **not a Draft** and **Stanislav Yargunkin (`stanislav`) is its assignee**. Assignee, not reviewer — the *Reviewers* field stays empty; that is how every MR in his queue looks. Until both hold, the MR is work in progress whatever the description says.

Before flipping it:

1. The source branch is current with the target (workspace `CLAUDE.md`: merge `origin/<target>` before every push and before asking for review).
2. The MR pipeline is green — read the log of a red job, not the badge: `N flaky` in an e2e job is a pass on retry, `N failed` is a failure.

Do not park the MR as Draft while CI runs: a `Draft:` title sets `DRAFT_MR=true` (`.gitlab-ci.yml`) and the MR pipeline then holds only the manual stand jobs — status `skipped`, nothing proven. Create it ready, leave the assignee empty until green, then set the assignee — [REFERENCE.md](REFERENCE.md) → *Hand over for review*. The assignee is what puts the MR in his queue.

## Show an iteration on the stand («скинь на стенд», «покажи Мачулину»)

A UI change goes to whoever judges the design — for Gramax UI, Alexander Machulin (`alexander.machulin@ics-it.ru`) — as the MR stand `https://mr-<IID>-app.gram.ax/`, one iteration at a time. Every iteration:

1. Push after *Green locally before pushing* and let the **whole** MR pipeline run. `deploy-web-stand-mr` has `needs: []` and is up first, but the stand is announced only once the pipeline is green: a stand on red code wastes the reviewer's look. Cancel the other jobs only when АЛ asks for a stand-only build, and say so in the message; the MR still needs a full green pipeline before *Handover for review*.
2. Check that the stand serves this build: fetch its `index.html` and grep the `assets/index-*.js`/`.css` it names for something only this change adds (a class, a CSS variable, a string).
3. Screenshots of each state the change is about — at rest and on hover, before and after a click — from the built app (the local e2e stand or the MR stand). Shoot the changed element itself (`locator.screenshot`, `deviceScaleFactor: 2`) so a small control is readable: a whole 2560 px screen scaled down in a chat hides a 2 px line. Do not crop the file afterwards.
4. One message with the screenshots attached — `ymsg gallery` (workspace skill `yandex-messenger`), not `send` plus an `image` per picture:
   - what changed since the version they saw, in plain words: what they will see, not how it is built;
   - the stand link on its own line;
   - what to do to see it, as numbered steps, including content they must create first (a wide table, a nested article);
   - any trade-off they did not ask for (a control moved, a width changed), named with its reason in one clause.
5. The same screenshots go to the MR's `## Screenshots` and to the task on the board.

## Review workflow

**The order is mandatory.** Any review request on a Gramax MR (including `/requesting-code-review`, `/code-review`, `/review`, "посмотри MR", "ревью MR") enters here first. Steps 1–3 happen before reading any diff.

1. **First — read every linked source.** Open the task/issue/bug links in the MR description before anything else: Gramax Board (`board/` local file, see *Board task URL → local file*), YouTrack (`youtrack` skill: `bun .claude/skills/youtrack/scripts/youtrack.ts show --id <ID>`), GitHub issue (`gh issue view <N> --repo Gram-ax/gramax`), Bugsnag (`bugsnag` skill). Without the source you can't tell if the diff actually fixes the reported symptom or matches the task scope. No link at all on a non-Fix MR → that's already a checklist fail (step 2).
2. **Then — *Reviewer checklist (hard block)*.** Check title + description + task link + `## Notes`. Any item missing → step 3. **Do not delegate code review. Do not read the diff for review. Do not approve.** Separately — *Minor: source behind target* (not a blocker, see below): note it in a comment, but don't stop the review.
3. **Description fails** — one regular (not inline) comment using the *Missing description comment* template. Wait for the MR to be updated. The turn ends.
4. **Checklist passed** — review the code against the task source from step 1 and the rules in `gramax/CLAUDE.md`. Hand parts of a large diff to subagents only when they are independent; brief each with the task source and the checklist result.
5. **Code findings always as inline comments** on specific lines — inline-discussion command in [REFERENCE.md](REFERENCE.md) → *Inline comments* (`gh pr comment` for the GitHub mirror). One thread = one finding. Don't put several problems in one comment.
6. A summary comment — only if there are cross-file observations not tied to a line. Otherwise inline threads are enough.

Breaking the order (code review before checking the description) = breaking the convention, even if the code comments are useful.

## Inline comment style

- **One comment = one thread on one line.** No "and also on line 42 …" inside a thread.
- **No status emoji** (🔴🟡🟢, ❌✅, ⚠️). Severity — in text or not at all; priority reads from the wording.
- **Structure:**
  1. First paragraph — what's wrong, to the point.
  2. Second paragraph — the fix. A code block if appropriate.
- No "nice to have", "consider", "maybe" without explanation. If you propose it, justify it.

### Good inline example

```
`isStructuralFsPath` filters by `category.yaml`/`docroot.yaml`, but in this project
those files are named differently — `_index.md` (`CATEGORY_ROOT_FILENAME`) and `.doc-root.yaml`.
Because of this a change to `_index.md` goes into the `patch` branch and is lost.

Use the constants from `app/config/const.ts`:
​```ts
import { CATEGORY_ROOT_REGEXP, DOC_ROOT_FILENAMES } from "@app/config/const";
return CATEGORY_ROOT_REGEXP.test(name) || (DOC_ROOT_FILENAMES as readonly string[]).includes(name);
​```
```

### Bad inline example

```
🔴 Critical: hardcoded filenames + 🟡 also consider regex variants + 🟢 nit: rename var.
```

Why it's bad: three topics in one thread, status emoji, no fix.

## Replying to a review thread

Answer the reviewer's point, not an easier question.

- **A proposed alternative is the subject.** Say what in it is right, then where it breaks, case by case (before → after), best with bugs that already happened. Numbers showing the current code is fine come after, as the price comparison, never instead. Your own counter-proposal goes last.
- **Two reviewers in one thread — a part for each**, on their own question.
- **Declined proposal — the reviewer resolves the thread.** Reply and leave it open.

## Missing description comment

No description / link / required `## Notes` — post a **regular** (not inline) comment:

```
The MR does not pass the review checklist:

- [ ] Title = name of the work + what the MR does (`us/my-branch: what changes`; epic work carries the epic code, a series carries its position: `epic/git-perf (4/4): …`)
- [ ] Description (1–3 sentences, no heading, по-русски)
- [ ] Task link in Gramax Board (`https://app.gram.ax/...`) or YouTrack (`https://support.ics-it.ru/issue/...`) — **optional for Fix-MR**; GitHub issue / Bugsnag are allowed, or none if the fix is self-describing
- [ ] `## Notes` (if the diff has non-trivial places)
- [ ] `## Architecture` with a Mermaid diagram (if the diff changes architecture)

Details and templates: skill `merge-request` (`.claude/skills/merge-request/SKILL.md` in this repo).
Update the description and ping for re-review.
```

Only the missing items stay as checkboxes. Code review is not done until the description is in order.

## Reviewer checklist (hard block)

Check BEFORE the code. Any item not done → **don't approve**, one comment listing what's missing + ask to update and re-run the review. The rule is not waived by deadline pressure, MR size, or "it's obvious anyway".

1. **Title** — name of the work + what the MR does, in English (see *Title*). Epic work carries the epic code. A title that names only the outcome, or only the work, is a fail. A title that has both halves passes whatever its spelling: `us/ workspace-tools: …` for branch `us/workspace-tools-fragments-templates` is fine. Do not ask for it to match the branch letter for letter, and do not rename it yourself.
2. **Description** — a short lead paragraph at the top, no heading, **in Russian** (terms in English — see *Style rules*). US/Bug/Docs — what the user gets. Tech/Research/Epic — why we change it. A `## What` heading is forbidden.
3. **Task link** in Gramax Board (`https://app.gram.ax/...`) or YouTrack (`https://support.ics-it.ru/issue/<PROJECT-NNN>`) — in the description or right after. Several tasks — a list of links is allowed. **Fix-MR exception**: link is optional; GitHub issue (`https://github.com/gram-ax/gramax/issues/...`), YouTrack, Bugsnag are allowed, or none if the description is self-describing (symptom + cause + fix).
4. **`## Notes`** — there are non-obvious places in the diff → explained. None — omit the section, don't write `n/a`.
5. **`## Architecture`** — the diff changes architecture (new module/service/layer, moved responsibility, changed data flow) → a Mermaid diagram is required. No architecture change — section must be absent.

### Minor: source behind target (not a blocker)

Source lagging behind target is a **minor remark, not a hard block**. Don't stop the review, don't refuse approval over it. Branch is behind (`The source branch is N commits behind the target branch`) — just note it in a comment: suggest pulling merge/rebase target → source so the diff doesn't mix real changes with target-branch drift. Check via the diverged-commits API ([REFERENCE.md](REFERENCE.md) → *Diverged commits*) or by eye in the UI. Often it lags simply because target moved ahead — that's normal.

What you don't do (per the hard-block items above):

1. Don't approve.
2. One comment: list what to add + a link to the skill.
3. Wait for the update.

## Board task URL → local file

A link `https://app.gram.ax/gitlab.ics-it.ru/dr/gramax-board/<branch>/-/<path>` → read from workspace `board/`. Take the part after `/-/` (the extension is not shown in the URL), try two variants:

- file: `board/<path>.md`
- category: `board/<path>/_index.md`

Example: `.../epic/native-chtenie-kataloga/fs-watcher-live-reload` → `board/epic/native-chtenie-kataloga/fs-watcher-live-reload.md`.

## Examples

### Good — US

Title: `us/desktop-context-menu: copy media from desktop context menu`

```markdown
В desktop context menu теперь можно копировать media. Ссылки копируются с доменом `app.gram.ax` вместо `tauri.localhost`.

Task: https://app.gram.ax/gitlab.ics-it.ru/dr/gramax-board/master/-/uncategorized/desktop-context-menu
```

(The *Notes* section is omitted — no non-trivial places.)

### Bad — US

```markdown
## What
Swapped the URL in the clipboard handler via IPC. Added a hook in TauriContextMenu.
```

Why it's bad: a `## What` heading is forbidden, body in English instead of Russian, file/function names instead of meaning for the user, no task link. A title of `Fix clipboard` would fail the same way — no name of the work, and nothing about what actually changed.

### Good — Tech

Title: `feat/native-fs-watcher: native FS watcher with FE live-reload`

````markdown
Нативный FS watcher + проводка событий на FE: live-reload frontmatter и контента текущей статьи, обновление left-nav, redirect при удалении статьи.
Task: https://app.gram.ax/...

## Notes
- `rename.rs`: Removed+Created в одном batch схлопываются в Renamed по basename, fallback — позиционный.
- `Article._loadContent` перечитывает `_props` — иначе frontmatter оставался stale после invalidateContent.
- Точечный patch вместо полного re-parse: сохраняет item-ID, важно для undo/redo.

## Architecture
```mermaid
flowchart LR
    FS[notify watcher] --> R[rename.rs coalesce] --> BUS[event bus] --> FE[CatalogFsHandler live-reload]
```

## Tests
- Rust: `cargo check --workspace --all-targets`, rename 6/6, `watch.rs` green.
- JS: `CatalogFsHandler.unit.test.ts` 10/10.
````
