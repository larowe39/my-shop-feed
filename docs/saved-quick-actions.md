# Manage items in Saved

Profile → Saved can remove a saved item directly from its card. The action
removes the save, not the listing, and does not navigate away from the
collection. If the save couldn’t be removed, the card comes back and the
screen explains what happened.

Undo restores only the most recently removed item, and only after an explicit
tap. Restoring uses an idempotent add for the current user and listing: it
cannot toggle an already-saved item off. No public listing state or other
person’s collection is changed.

```sh
PENCHANT_SMOKE_SAVED_ACTIONS=1 npm run beta:smoke:web
```

The browser fixture checks a failed removal, retry, the remaining collection,
and undo. It uses no hosted writes.
