# Saved collection search

Profile → Saved can now search saved product titles and brands with the same
accent and typo matching as discovery. Category chips narrow the saved list;
a chip appears only when a currently visible saved item matches it. Clearing
filters restores the unfiltered order, including uncategorized saves. A count
like “1 of 2” describes visible matches, not deleted or hidden items.

Filtering runs entirely on the collection the app already loaded. It does not
send the search text, search the full catalog, change any saves, or broaden
seller visibility. The query is local to the profile instance for the current
account and is not persisted.

```sh
node --test scripts/test-saved-collection.mjs
PENCHANT_SMOKE_SAVED_COLLECTION=1 npm run beta:smoke:web
```

The browser fixture checks combined filters, accent matching, clearing, and
a blocked seller. Nothing is written to a hosted database.
