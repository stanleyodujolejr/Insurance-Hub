# Insurance-Hub

Static study pages for life and health licensing practice.

**Published from `main` today:** Virginia, Maryland and Georgia exam pages, linked from `index.html`. Progress stays in the browser until a student turns on auto-send. The Apps Script those pages post to is in `apps-script/live/`. Pushes to `main` that change that folder deploy it. One-time setup is in `DEPLOY.md`.

**Georgia:** practice for Pearson VUE 12-GA-01, 12-GA-02, and 12-GA-05. Sources, weights, and what was not verified are in `GEORGIA_SOURCES.md`. Georgia opt-in progress send is live (`GA_SYNC_LIVE` is true). After a student turns it on, the page posts to the same web app as Maryland and Virginia, with `state` `GA`. See `APPS_SCRIPT_GA_SETUP.md`.

`STUDY_PLAN.md` is the Maryland and Virginia study handoff. It is not a Georgia plan.

## Mode navigation

The **Switch mode** menu links every hub page directly. Edit the route list, labels, or styling in tools/inline_navigation.mjs and run it with Node to refresh all copies. The generated menus work in local HTML files without downloads or scripts.

## Maryland study and presentation pilot

- **Today:** start a guided session using due items and outline-weighted gaps, or do a five-question sprint. Only answers within the active Today set count toward finishing it.
- **Ready to Book?** A practice signal, not a pass prediction. It uses two full timed mocks on different days for the selected track within 21 days, domain coverage, and first-seen scored questions. First-seen is based on this browser’s practice history and the retained mock records. Old, half-length, other-track, and mini mocks still appear in the existing report, but do not qualify as booking evidence.
- **Client Conversation Lab:** three fictional two-turn cases with private, in-page writing, a self-check, sample responses, and public source cards. No responses are saved or sent. Product-specific policy details must be checked against approved current material before use with clients.
- **Coach Huddle:** learners choose whether to share their ordinary copied Progress Report. The coach inputs an alias and report locally and sees group areas to practice plus a 15-minute teach-back. It does not use the existing sync service, and the worksheet is not persisted.

## Editing the confidence layer

What the three exam pages share about confidence - the state machine behind a knew, guessed or skipped answer, known counts, guessed and skipped totals, calibration, and the confidence lines of the progress report - lives in `ihub_confidence.js`.

The pages keep a pending answer in different shapes, so each one wraps the shared functions: MD and VA pass a practice-set index, GA passes its open-prompt context, and both hand over the page's own `srsAll`, `qid`, `SRS_DAYS` and `SRS_MAX` as `CONF_ENV`. Repainting, the header hold and the coach button stay in the page.

`IHUB_CONF.TEXT` holds the wording - the prompt question and its label, the button labels, the hint and the note - so a wording change is made once and reaches all three pages. The markup around it stays per page, because MD and VA build the prompt as an HTML string and GA builds it as DOM nodes.

Each page carries a generated copy inline, inside its own `<script>` block between a `BEGIN ihub_confidence.js` and an `END ihub_confidence.js` marker comment. The pages must keep working as offline single files, so the copy is never loaded with a `<script src>`.

Edit `ihub_confidence.js`, never the generated block in a page, then rebuild the copies:

```
node tools/inline_confidence.mjs
```

Both test suites check that every page copy matches the module and fail with the rebuild command when one has drifted. `node tools/inline_confidence.mjs --check` runs the same check on its own.

## Editing the counters

What the three exam pages count over a lifetime - questions answered, answers right, the per-topic scores and days studied - is not written as answers happen. It is a fold over `state.base` (a checkpoint) and `state.reviewHistory` (the answer log), in `ihub_stats.js`.

`IHUB_STATS.apply(state, qidTopics())` is the only writer: the answer handlers push their log entry and then call it, `load()` calls it after migrating a save written before the checkpoint existed, and every repaint calls it again. `save()` folds the entries it drops when the log hits its 500-entry limit into `state.base`, so trimming the log no longer loses lifetime totals or days studied.

The same call derives the confidence mirrors: `state.topicGuessed` and `state.topicSkipped` are the sum of the `guessed` and `skips` each `state.srs` record already carries, over the page's question-id-to-topic map (`qidTopics()`, built once from `BANK`). A record whose question is no longer in the bank counts toward no topic. The prompt counters (`confAsked`, `confAnswered`, `confSkipped`) are still updated as answers happen, because they count interactions rather than answers.

A profile saved before the mirrors were derived gets them replaced on its first load, so its "Guessed right" line and its known accuracy can move once, to what the per-question records actually hold. The sync payload carries neither map: the report text it sends is built from the derived mirrors, and its summary carries only the overall guessed count as `guessed`.

Like the confidence layer, each page carries a generated copy inline between a `BEGIN ihub_stats.js` and an `END ihub_stats.js` marker comment. Edit `ihub_stats.js`, never the copy in a page, then rebuild:

```
node tools/inline_stats.mjs
```

`node tools/check.mjs` fails when a copy has drifted and when a page counts answers by hand again.

A record for a question the bank no longer holds is dropped from `state.srs` on load (`IHUB_STATS.prune`). The page can never schedule or show that question again, and the mirrors already counted it toward no topic, but the tracked, mastered, learning and due lines counted the record anyway, so a profile carrying one shows a smaller SRS count after this change. Nothing is dropped unless the page's question map has ids, so a page that failed to load its bank keeps the store. The next save writes the pruned store, and a question added back to the bank starts from a fresh record.

The flashcard store is pruned the same way (`IHUB_STATS.pruneCards`), keyed by term text: a record for a term the deck no longer carries is dropped on load. The card counters walk the deck, so such a record was never counted, but it stayed in the save and would have brought its old schedule back if the term was restored.

## The save, and the backup

`ihub_store.js` is the only code that writes a page's save. A write keeps the copy it replaces in a second slot (`<key>:prev`), a read falls back to that slot when the main one will not parse, and a save that cannot be read at all is left untouched: the page stops writing and says so instead of overwriting it. Starting up no longer deletes a save when a step throws.

A failed write is shown to the student rather than swallowed. The Report tab has **Download backup** and **Restore backup** — a JSON file that can move a save between devices. Restoring asks before replacing anything, and the save it replaces stays in the previous slot.

Edit `ihub_store.js`, never the copy in a page, then rebuild:

```
node tools/inline_store.mjs
```

## The progress send

Auto-send is opt-in per device and posts to the Apps Script in `apps-script/live/`, which is deployed to **Anyone**. Three guards now sit on that path.

The key: set `SYNC_TOKEN` in the Apps Script's **Project Settings → Script properties** and the script refuses any post whose `token` does not match. The Teams tab writes that key into every link it hands out (`?team=<code>&k=<key>`), and the page keeps it and sends it back. With no `SYNC_TOKEN` set the script behaves as before, so an unconfigured deployment keeps working.

Setting the key, or changing it, invalidates every team link already handed out: a link with no key or with the old one is refused, and a device that keeps the old key keeps failing until it opens a fresh link from the Teams tab. Set the key before handing links out, and re-send them after any change. Removing the property goes back to accepting posts without a key.

### Turning the key on

The key does nothing until the version the web app runs is the one that checks it, and the order below is what keeps the old links working for as long as possible.

1. **Deploy the script first.** Merge to `main` and watch **Actions → Deploy Apps Script**. The workflow pushes `apps-script/live/`, and, when `DEPLOYMENT_ID` is set, points the existing web app at the new version so the URL does not change. If that secret is missing the run still pushes but logs that deploy was skipped, and the live URL keeps serving the old script: add the secret as `DEPLOY.md` says and run the workflow again from `main`. The token check exists only once the web app is on the new version.
2. **Run the editor check before setting the key.** In the Apps Script editor run `testGeorgiaRow`. It posts one row through `doPost`, checks it, and deletes it again. Once `SYNC_TOKEN` is set that test is refused as unauthorized, because it posts without a key, so run it now rather than after step 3.
3. **Set the property.** In the editor open **Project Settings → Script properties → Add script property**: name `SYNC_TOKEN`, value a long random string. Script properties are read on every request, so no redeploy is needed after this step. Do not commit the value, paste it into a page, or put it in chat.
4. **Reissue the links, then hand them out.** In the editor run `teams()`. It rewrites the **Link** column of the Teams tab so every link carries `&k=<key>`. The moment the property is set, a link handed out earlier is refused, and a device that keeps the old key keeps failing until it opens a fresh link: the page stores the key from `?k=` over the one it had, so opening the new link is all a student has to do. Reissue on the day you set or change the key, and send the new links before telling anyone the key is live.
5. **Check one link end to end.** Open a fresh link on a phone, turn auto-send on, answer a question, and confirm the row reaches `Latest`. If nothing arrives, the page is sending a key the script does not have: compare the `k=` in the link with the property value. A post refused this way shows in the sync box and is not retried.

The window where links are refused is between step 3 and step 4, so do those back to back. Deleting the `SYNC_TOKEN` property ends the check and makes the old keyless links work again.

Delete: the page's sync box has **Delete from sheet**, which posts `op: 'delete'` with the name, state, team and key. The script removes that person's rows from `Latest`, `Results` and `Log`, matched on all three so a namesake on another team is left alone. The page turns auto-send off once the Sheet confirms, and the progress on the device is not touched.

Retry: a failed send is kept as pending, with the try count and the next try time stored next to the opt-in. Tries back off 1, 4 and 16 minutes, then an hour, and happen on the next study session, when the tab becomes visible again, or when the browser comes back online. A refusal (a wrong key, a bad payload) is not retried: the same body would be refused again, so it is shown and dropped. `tests/sync-hardening.mjs` runs all three guards against all three pages.

## Practice follows the exam blueprint

`ihub_blueprint.js` allocates a practice set's seats across the official weights in `OUTLINE_WEIGHTS` instead of drawing topics uniformly: Insurance Regulation is 30% of the Maryland exam, so it is 30% of a random-mix set. `plan()` does the allocation (largest remainder, skipping domains with no questions) and `pick()` turns it into questions without duplicates, redistributing any shortfall. Topic, weak-area and due-for-review modes keep their own selection.

`coverage()` is what `tests/bank-check.mjs` uses to fail when a topic the outline weights has no questions at all.

Edit `ihub_blueprint.js`, then rebuild:

```
node tools/inline_blueprint.mjs
```

## The answer-length ratchet

`tools/answer-tell.mjs` reports how often the correct option is the longest of the four — a cue a student can answer on without knowing the material. `node tools/check.mjs` runs it with `--ratchet`, which fails when a page gets worse than the ceiling in `tools/answer-tell-baseline.json`. Lower a ceiling with `--write-baseline` as questions are rewritten; it refuses to raise one.

## Adding a new state page

`tools/new_state.mjs` builds a new state exam page from a JSON outline. It copies the MD page so the practice, final exam, coach, sync, print and storage wiring stay the same, swaps in the state content, and refreshes the four shared layers from the current `ihub_*.js` files. The output is still one offline file with no `<script src>`.

`examples/new_state_outline.json` is a small working outline. Copy it and fill in these fields:

- `code`: two capital letters for the state, for example `TX`.
- `name`: the state name, for example `Texas`.
- `licensing` (optional): defaults to `Life & Health`.
- `exam`: `{label, series, scored, unscored, minutes}`. `items`, when set, must equal `scored + unscored`. The template uses a 70% pass mark, so `passPercent` may be left out or set to 70.
- `topics`: topic groups, each `{group, topics: [{ch, label}]}`. Mark the state law group with `"stateLaw": true`, or leave it unmarked and make it the last group.
- `outline`: weighted domains `{key, name, weight, items, topics}`. The weights add up to 1 and `items` adds up to `exam.scored`.
- `bank`: questions `{topic, question, options: {A, B, C, D}, correct, explanation}`. `newBank` is an optional second list appended after `bank`.
- `glossary` (optional): coach and flashcard entries `{term, aliases, definition}`, or `[term, aliases, definition]` arrays.
- `chips` (optional): coach starter questions.
- `storageKey` (optional): the browser save key. Defaults to `<state code lowercased>_exam_v1`.
- `targetPage` (optional): default output file name, for example `TX_Exam_Prep.html`.
- `exportTitle` and `subtitle` (optional): override the PDF heading and the header subtitle.

Build the page:

```
node tools/new_state.mjs --outline states/tx.json
```

Use `--out path/to/Page.html` to write somewhere else, `--check` to compare an existing output with the outline without writing, and `--force` to replace a file the generator did not make. `--base` selects another template, but only `MD_Exam_Prep.html` (the default) has the expected layout today.

The generator refuses an outline that breaks these rules: unique topics, all topics covered by a question, every question has exactly options A to D and one correct letter, an explanation of 40 or more characters, outline weights that add up to 1, outline items that add up to `exam.scored`, and no old state name or code left in the page outside the shared layers. `node tests/new-state.mjs` checks the generator against the sample outline.

When the page is ready, add it to `index.html` and add a step for it in `tools/check.mjs` by hand.

## Before you push

One command runs every check in the repo:

```
node tools/check.mjs
```

It checks the generated confidence and stats copies, the inliner, confidence and stats module tests, the question banks, the answer-length ratchet, the offline asset rule, the card and SRS orphan sweeps, and both page suites. To run it automatically before each push:

```
git config core.hooksPath tools/hooks
```

GitHub Actions is not used for these checks, so this command and the hook are the gate. `git push --no-verify` bypasses it deliberately.
