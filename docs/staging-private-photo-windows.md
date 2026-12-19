# PENCHANT: private-photo staging deployment from Windows

Use a personal computer, not a public or shared computer. This procedure
is for the exact PENCHANT Staging project only and does not deploy the app
or change account deletion or production.

On December 18, 2026, the Windows CLI verified access and registered
`private-listing-photo` from the reviewed iPhone candidate. The helper
left the preview switch off. Registration was confirmed; no live photo
authorization or native preview test was completed.

From the PENCHANT beta checkout on the connected PC:

1. Make sure Node.js 20 or later is installed. In your own terminal, sign in
   when prompted by Supabase. Do not send a password, token, or code in chat.
   The CLI version is pinned to the version verified during preparation:

   ```powershell
   npx --yes --package supabase@3.7.0 -- supabase login
   ```

2. Check the package and verify access without making hosted writes:

   ```powershell
   node scripts/staging/deploy-private-photo-gateway.mjs --plan
   node scripts/staging/deploy-private-photo-gateway.mjs --check
   ```

3. On the approved staging run, register just the private-photo function:

   ```powershell
   node scripts/staging/deploy-private-photo-gateway.mjs --deploy-staging vmyxehlsuxkgfebbbzmv
   ```

The script compares the two deployable files to the reviewed hashes. It
copies only those files into an isolated folder and directs the CLI to one
named function on the fixed staging project. It checks staging inventory
before deployment and verifies registration afterward. If registration is
uncertain, check the staging inventory before retrying.

Registration is not enablement. For the next separately authorized trial,
use the [private listing photo checks](staging-private-listing-photos.md#staging-acceptance-after-authorized-cli-login),
not the separate `private-fixture-photo` sandbox guide. Confirm the
registration before considering a redeploy. Use a disposable image on a
listing owned by a designated photo fixture user, a second non-owner
account, and a guest check. The existing buyer pilot account and demo
listing are not evidence that the owner-only fixture has been set up.

The normal `pilot:iphone` command intentionally strips client preview flags.
Before any authorized iPhone photo run, prepare a separate Staging-only
client launch with the preview flag, and verify the normal buyer launcher
still keeps preview off. Restore the server flag to off if the trial fails
or remains uncertain. Never upload an existing personal photo, share a
token or service key, or relax a Storage policy to make the test pass.

See [Supabase CLI sign-in and deployment](https://supabase.com/docs/guides/functions/quickstart).
