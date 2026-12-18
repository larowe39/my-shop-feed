# PENCHANT: private-photo staging deployment from Windows

Use a personal computer, not a public or shared computer. The cloud CLI
created a temporary authorization but could not use it; the unused token was
revoked. The staged handler remains off. This procedure is for the exact
PENCHANT Staging project only and does not deploy the app or change account
deletion or production.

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

Registration is not enablement. Keep the staging switch off until the live
fixture window is ready. Then follow the [gateway verification](staging-private-photo-gateway.md)
for authorized, signed-out, and fresh sessions. Restore the staging switch
to off if a test fails or the live result is uncertain. Never upload an
existing personal photo or alter the original media bucket.

The command selection and failure paths passed local tests with a mock CLI.
Actual Windows execution and live registration have not been verified.
See [Supabase CLI sign-in and deployment](https://supabase.com/docs/guides/functions/quickstart).
