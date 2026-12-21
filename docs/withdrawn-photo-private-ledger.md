# Feedback from an unavailable photo

With the private Ledger enabled, a signed-in person can open a blank feedback
form from the unavailable photo screen. The separate Find another photo
action remains available. Opening the form does not send anything. A
submission contains the fixed Photo section and the text the person typed;
it does not attach the unavailable photo's ID, URL, creator or title.

Offline rehearsal: signed-out entry, visible and unavailable photos after
sign-in, one explicit private submission, no normal account read-back,
keyboard return to Search. The browser fixture and in-memory database do not
send feedback to a hosted service.

```sh
PENCHANT_SMOKE_ACCOUNT_SHARED_POST=withdrawn PENCHANT_SMOKE_WITHDRAWN_SHARE_LEDGER=1 \
  node --test scripts/test-iphone-beta-web.mjs
```

The follow-up rehearsal sends one blocked-photo note and then one disliked
Search note in the same test. It verifies that the operator's count report
separates them by section, no note or entry ID appears in the count report,
and Search's typed query is not part of the submission.
