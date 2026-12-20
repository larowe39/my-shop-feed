# iPhone photo publish: Stage-only triage

Keep the failed draft. First reproduce at most once with the exact current
candidate, a disposable sample photo and the intended Staging fixture account.
Record the HTTP status and roughly when it happened. Photo upload occurs
before the post row is inserted. A separate taste table warning does not
explain a Storage upload error.

If the photo is rejected again, an authorized operator can open the approved
Staging project's Storage logs for that time. Share only the short error
name and status, not the full request path, user ID, authorization header,
JWT, signed URL, key, raw event or image. Do not open bucket access to fix a
generic 400.

If logs indicate a missing bucket, rejected image type or permission issue,
run `scripts/staging-photo-upload-readiness.sql` in that project's SQL
Editor, not PowerShell. It returns one short metadata row, reads no accounts,
posts or image objects, and does not change a flag, policy or record. A
present policy is not proof the selected account passes it. Compare against
the approved synthetic publisher setup; do not enable production changes
or change the Stage account permissions from a guessed cause.

If you need a fixed summary, save only the metadata result to a local JSON
file. The interpreter reads no services, credentials, image files, or logs:

```powershell
Get-Content -Raw .\stage-photo-readiness.json | node .\scripts\interpret-staging-photo-readiness.mjs
```

If an exact prepared JPEG byte count is known separately, add
`--prepared-bytes COUNT`. An unknown bucket limit is not unlimited. A
configured result only describes metadata; it never confirms which account
can upload. For an unexpected public bucket, check that the project and
settings are the intended Staging configuration and stop before testing.
Don't infer a fix from a generic HTTP status or make storage public.
