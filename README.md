# Insurance-Hub

Static study pages for life and health licensing practice.

**Published from `main` today:** Virginia and Maryland exam pages, linked from `index.html`. Progress stays in the browser until a student turns on auto-send. The Apps Script those pages post to is in `apps-script/live/`. Pushes to `main` that change that folder deploy it. One-time setup is in `DEPLOY.md`.

**This branch, not the published site until it is merged and the Pages site is updated:** Georgia practice for Pearson VUE 12-GA-01, 12-GA-02, and 12-GA-05. Sources, weights, and what was not verified are in `GEORGIA_SOURCES.md`. Georgia opt-in progress send is live (`GA_SYNC_LIVE` is true). After a student turns it on, the page posts to the same web app as Maryland and Virginia, with `state` `GA`. See `APPS_SCRIPT_GA_SETUP.md`.

`STUDY_PLAN.md` is the Maryland and Virginia study handoff. It is not a Georgia plan.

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

## Before you push

One command runs every check in the repo:

```
node tools/check.mjs
```

It checks the generated confidence copies, the inliner and confidence module tests, the question banks, the offline asset rule, and both page suites. To run it automatically before each push:

```
git config core.hooksPath tools/hooks
```

GitHub Actions is not used for these checks, so this command and the hook are the gate. `git push --no-verify` bypasses it deliberately.
