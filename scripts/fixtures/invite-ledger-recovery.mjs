import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { asLedgerViewer, openFeedbackLedgerFixture, readOperatorLedger } from "./feedback-ledger-db.mjs";
import { summarizeLedger } from "../summarize-feedback-ledger.mjs";

// Runs only inside the existing loopback browser guard. The operator
// database is disposable; neither the app nor the test contacts Staging.
export function reportInvitedPhotoSearchProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "search", section: "Search", text: "The Search screen stopped loading photos after I signed in.",
    family: "search-", topic: "search-read-stalled",
    nextCheck: /Search \/ Search results not loading: With a disposable viewer, retry the Search read/,
    excluded: /Search reports no matches/,
  });
}

export function reportFollowingReadProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "feed", section: "Feed", text: "The Following feed kept loading after I opened it.",
    family: "following-feed-", topic: "following-feed-stalled",
    nextCheck: /Feed \/ Following feed not loading: With a disposable viewer, retry Following/,
    excluded: /feed is empty/i,
  });
}

export function reportForYouReadProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "feed", section: "Feed", text: "The For You feed never loaded after I signed in.",
    family: "for-you-feed-", topic: "for-you-feed-stalled",
    nextCheck: /Feed \/ For You feed not loading: With a disposable viewer, retry the feed read/,
    excluded: /Following feed not loading/,
    trigger: "Report feed problem privately",
  });
}

export function reportCreatorPageReadProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "creator", section: "Creator", text: "The creator profile timed out when I opened it.",
    family: "creator-page-", topic: "creator-page-stalled",
    nextCheck: /Creator \/ Creator page not loading: With a disposable viewer, retry the creator profile/,
    excluded: /Finding a creator: Open the creator|Post edit awaiting confirmation/i,
    trigger: "Report creator page problem privately",
  });
}

export function reportPhotoPageReadProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "photo", section: "Photo", text: "The photo page timed out when I opened it.",
    family: "photo-page-", topic: "photo-page-read-stalled",
    nextCheck: /Photo \/ Photo page not loading: With a disposable viewer, retry the photo page/,
    excluded: /Saved change awaiting confirmation|Post edit awaiting confirmation/i,
    trigger: "Report photo page problem privately",
  });
}

export function reportPhotoImageProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "photo", section: "Photo", text: "The photo image never loaded after retrying.",
    family: "photo-image-", topic: "photo-image-load-failed",
    nextCheck: /Photo \/ Photo image not loading: With a disposable viewer, retry only the image/,
    excluded: /Photo page not loading|Saved change awaiting confirmation/i,
    trigger: "Report photo image problem privately",
  });
}

export function reportProfileEditorReadProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "account", section: "Account", text: "Edit Profile kept loading before I could edit anything.",
    family: "account-profile-", topic: "account-profile-editor-stalled",
    nextCheck: /Account \/ Edit Profile not loading: With a disposable viewer, use Back or retry the profile read/,
    excluded: /saved changes|profile updated/i,
  });
}

export function reportProfileSaveConfirmationProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "account", section: "Account", text: "Saving my profile is still waiting for confirmation.",
    family: "account-profile-", topic: "account-profile-save-unconfirmed",
    nextCheck: /Account \/ Profile save awaiting confirmation: With a disposable viewer, check whether the original profile save completed/,
    excluded: /Edit Profile not loading|retry the profile read/i,
  });
}

export function reportPostEditConfirmationProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "post", section: "Posting and editing", text: "Saving my post changes is still waiting for confirmation.",
    family: "post-edit-", topic: "post-edit-save-unconfirmed",
    nextCheck: /Posting and editing \/ Post edit awaiting confirmation: With a disposable creator, check whether the original post edit completed/,
    excluded: /Profile save awaiting confirmation|a failed photo upload/i,
  });
}

export function reportBookmarkConfirmationProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "photo", section: "Photo", text: "My bookmark change is still waiting for confirmation.",
    family: "bookmark-", topic: "bookmark-confirmation-unavailable",
    nextCheck: /Photo \/ Saved change awaiting confirmation: With a disposable viewer, recheck the confirmed Saved state/,
    excluded: /Post edit awaiting confirmation|Profile save awaiting confirmation/i,
  });
}

export function reportPublishReminderProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "post", section: "Posting and editing",
    text: "Couldn’t check or save the publish reminder on this device.",
    family: "post-publish-", topic: "post-publish-reminder-unavailable",
    nextCheck: /Posting and editing \/ Publish reminder unavailable: With a disposable creator, check whether the local reminder can be read/,
    excluded: /Publication awaiting confirmation|Selected product tag unavailable|Photo upload rejected/i,
  });
}

export function reportUnavailableProposedProductTag(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "post", section: "Posting and editing",
    text: "This product tag is no longer available. The caption edit is still in my draft.",
    family: "post-product-", topic: "post-product-tag-unavailable",
    nextCheck: /Posting and editing \/ Selected product tag unavailable: With a disposable creator, discard only the unavailable product tag/,
    excluded: /Publish reminder unavailable|Publication awaiting confirmation|Photo upload rejected/i,
  });
}

export function reportStarterCatalogCheckProblem(page, context) {
  return reportPrivateOperationProblem(page, context, {
    surface: "post", section: "Posting and editing",
    trigger: "Report catalog check problem privately",
    text: "Only some catalog results were checked for my starter category.",
    family: "post-starter-", topic: "post-starter-catalog-check-incomplete",
    nextCheck: /Posting and editing \/ Starter catalog check incomplete: Keep the starter category selected/,
    excluded: /Missing product suggestion|Photo upload rejected|Barcode read, catalog unavailable/i,
  });
}

async function reportPrivateOperationProblem(page, { origin, viewerId, touch = false, operatorFixture, draftRoundTrip = false }, {
  surface, section, text: feedbackText, family, topic, nextCheck, excluded, trigger = "Ledger",
}) {
  const db = operatorFixture ?? await openFeedbackLedgerFixture();
  const prior = await readOperatorLedger(db);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const exact = (label) => page.getByText(label, { exact: true }).filter({ visible: true });
  const activate = async (name) => {
    const control = button(name);
    if (!touch) return control.press("Enter");
    await control.scrollIntoViewIfNeeded();
    const box = await control.boundingBox();
    const viewport = page.viewportSize();
    assert.ok(box && viewport && box.width >= 44 && box.height >= 44 && box.x >= 0 &&
      box.x + box.width <= viewport.width && box.y + box.height / 2 >= 0 &&
      box.y + box.height / 2 <= viewport.height, "the intended touch control fits the viewport");
    return control.tap();
  };
  const mintPath = (url) => url.origin === origin && url.pathname === "/rest/v1/rpc/new_ledger_request_id";
  const acceptPath = (url) => url.origin === origin && url.pathname === "/rest/v1/rpc/accept_ledger_feedback";
  const requests = [];
  let id;
  let releaseReceipt;
  let doneReceipt;
  const holdReceipt = new Promise((resolve) => { releaseReceipt = resolve; });
  const receiptEnded = new Promise((resolve) => { doneReceipt = resolve; });
  const mint = async (route) => {
    const request = route.request();
    assert.equal(request.method(), "POST");
    assert.match(request.headers().authorization ?? "", /^Bearer .+/);
    assert.equal(id, undefined, "an unconfirmed fixed draft must not mint a second ID");
    id = (await asLedgerViewer(db, viewerId, "select public.new_ledger_request_id() as id")).rows[0].id;
    return route.fulfill({ status: 200, json: id });
  };
  const accept = async (route) => {
    const request = route.request();
    assert.equal(request.method(), "POST");
    assert.match(request.headers().authorization ?? "", /^Bearer .+/);
    const body = request.postDataJSON();
    assert.deepEqual(body, { p_request_id: id, p_surface: surface, p_kind: "blocked", p_body: feedbackText });
    requests.push(body);
    const { rows } = await asLedgerViewer(db, viewerId,
      "select public.accept_ledger_feedback($1,$2,$3,$4) as accepted",
      [body.p_request_id, body.p_surface, body.p_kind, body.p_body]);
    assert.equal(rows[0].accepted, true);
    if (requests.length === 1) {
      await holdReceipt;
      try { return await route.fulfill({ status: 200, json: true }).catch(() => {}); }
      finally { doneReceipt(); }
    }
    return route.fulfill({ status: 200, json: true });
  };
  await page.route(mintPath, mint);
  await page.route(acceptPath, accept);
  try {
    const startDocument = await page.evaluate(() => performance.timeOrigin);
    await activate(trigger);
    assert.deepEqual(requests, [], "opening Ledger does not send a report");
    assert.equal(id, undefined);
    await exact("Feedback about: " + section).waitFor();
    await activate("I got stuck");
    const form = page.getByRole("textbox", { name: "Your feedback", exact: true });
    assert.equal(await form.inputValue(), "");
    if (draftRoundTrip) {
      const unsubmitted = "Synthetic private text I decided not to send";
      await form.fill(unsubmitted);
      await activate("Close");
      await exact("Discard this feedback draft?").waitFor();
      await activate("Keep editing");
      await form.waitFor();
      assert.equal(await form.inputValue(), unsubmitted);
      if (!touch) await form.and(page.locator(":focus")).waitFor();
      await activate("Close");
      await activate("Discard draft");
      await form.waitFor({ state: "hidden" });
      if (!touch) await button(trigger).and(page.locator(":focus")).waitFor();
      assert.equal(id, undefined, "drafting and discarding cannot mint a request");
      assert.deepEqual(requests, []);
      assert.deepEqual(await readOperatorLedger(db), prior, "neither draft text nor a placeholder reaches the operator");
      await activate(trigger);
      await activate("I got stuck");
      await form.waitFor();
      assert.equal(await form.inputValue(), "", "discarding clears the private draft");
    }
    await form.fill(feedbackText);
    await activate("Send privately");
    await page.getByRole("alert").filter({ hasText: "Couldn’t confirm that your feedback was sent." }).waitFor({ timeout: 11_000 });
    assert.equal(await form.inputValue(), feedbackText);
    assert.equal((await readOperatorLedger(db)).length, prior.length + 1);
    await activate("Retry sending privately");
    await exact("Feedback sent privately. Thanks for helping improve PENCHANT.").waitFor();
    await activate("Close");
    await form.waitFor({ state: "hidden" });
    if (!touch) await button(trigger).and(page.locator(":focus")).waitFor();
    releaseReceipt();
    await receiptEnded;
    assert.equal(await page.evaluate(() => performance.timeOrigin), startDocument);
    assert.equal(requests.length, 2);
    const all = await readOperatorLedger(db);
    assert.equal(all.length, prior.length + 1, "a retried receipt does not add another report");
    for (const row of prior) assert.deepEqual(all.find((entry) => entry.id === row.id), row);
    const rows = all.filter((row) => row.id === id)
      .map((row) => ({ ...row, created_at: new Date(row.created_at).toISOString() }));
    const report = summarizeLedger(rows, { expected: 1 });
    assert.deepEqual(report.groups, [{ surface, kind: "blocked", count: 1 }]);
    assert.equal(report.exportCountVerified, true);
    const specialized = report.sectionTopicMentions.filter(({ surface: source, topic: value }) =>
      source === surface && value.startsWith(family));
    assert.deepEqual(specialized, [
      { surface, topic, count: 1, blocked: 1, disliked: 0, suggestion: 0 },
    ]);
    const cli = fileURLToPath(new URL("../summarize-feedback-ledger.mjs", import.meta.url));
    const brief = spawnSync(process.execPath, [cli, "--expected", "1", "--format", "markdown"],
      { input: JSON.stringify(rows), encoding: "utf8" });
    assert.equal(brief.status, 0, brief.stderr);
    const targeted = brief.stdout.split("## Suggested first checks")[1];
    assert.match(targeted, nextCheck);
    assert.doesNotMatch(brief.stdout, excluded);
    assert.ok(!brief.stdout.includes(feedbackText));
    assert.ok(!brief.stdout.includes(id));

    assert.ok(!JSON.stringify(report).includes(feedbackText));
    assert.ok(!JSON.stringify(report).includes(id));
    await assert.rejects(asLedgerViewer(db, viewerId, "select count(*) from public.feedback_ledger"), { code: "42501" });
    await assert.rejects(asLedgerViewer(db, null, "select count(*) from public.feedback_ledger"), { code: "42501" });
  } finally {
    releaseReceipt();
    await page.unroute(mintPath, mint);
    await page.unroute(acceptPath, accept);
    if (!operatorFixture) await db.close();
  }
}
