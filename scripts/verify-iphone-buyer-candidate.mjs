import { runPilotChecks } from "./pilot-regressions.mjs";

// These are synthetic browser checks, not device or hosted credentials checks.
const candidateChecks = [
  "core",                    // Sign-in, Feed, Save, reload hydration and store open.
  "listingSignInOnboarding", // Buyer's first setup returns to the original listing.
  "savedActions",            // Remove, failed remove and explicit undo.
  "searchBrowseReturn",      // Search results preserve the return path.
  "stagingGuestFeed",        // Mocked Staging catalog requires a shopper sign-in.
].flatMap((name) => ["--suite", name]);

const [mode, extra] = process.argv.slice(2);
if (extra !== undefined || (mode !== undefined && mode !== "--plan")) {
  console.error("Usage: node scripts/verify-iphone-buyer-candidate.mjs [--plan]");
  process.exitCode = 2;
} else {
  process.exitCode = runPilotChecks([...candidateChecks, ...(mode ? [mode] : [])]);
  if (process.exitCode === 0 && !mode) {
    console.log("Buyer browser gate passed. This does not verify an iOS build or an iPhone.");
    console.log("Device gate is still pending: run the Expo Go staging pilot on this exact checkout.");
    console.log("See docs/iphone-expo-go-pilot.md and docs/iphone-buyer-acceptance.md.");
  }
}
