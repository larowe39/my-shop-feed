import { fileURLToPath, pathToFileURL } from "node:url";
import { runPilotChecks } from "./pilot-regressions.mjs";
import { assertPilotRevision, readPilotSource } from "./start-ios-staging-pilot.mjs";

export const photoRecoveryCandidateSuites = Object.freeze([
  "studioRepickAfterFailure",
  "pickerNavigationBoundary",
  "studioPhotoStorageDeadline",
  "keyboardStudioRecoveryJourney",
  "touchStudioFreshDraftAfterReceipt",
  "studioClearsRecoveredCaptionBackup",
  "studioRetainsDifferentCaptionBackup",
  "taggedComposerCaptionBackup",
  "postEditLostReceiptViewer",
]);

const usage = "Usage: node scripts/verify-iphone-photo-recovery-candidate.mjs --expect-revision FULL_GIT_SHA (--plan | --evidence UNUSED_FILE.ndjson)";

export function photoRecoveryEvidenceOptions(args) {
  const fixed = args[0] === "--expect-revision" && /^[a-f0-9]{40}$/.test(args[1] ?? "");
  if (fixed && args.length === 3 && args[2] === "--plan") {
    return { revision: args[1], plan: true };
  }
  if (fixed && args.length === 4 && args[2] === "--evidence" && typeof args[3] === "string" &&
      /^(?!-)[^\r\n]+\.ndjson$/.test(args[3])) {
    return { revision: args[1], plan: false, evidencePath: args[3] };
  }
  throw Error(usage);
}

const checkout = fileURLToPath(new URL("../", import.meta.url));

export function verifyPhotoRecoveryCandidate(args, {
  getSource = () => readPilotSource(checkout, process.env),
  run = runPilotChecks,
  output = console,
} = {}) {
  try {
    const options = photoRecoveryEvidenceOptions(args);
    assertPilotRevision(getSource(), options.revision);
    const suites = photoRecoveryCandidateSuites.flatMap(name => ["--suite", name]);
    const code = run([
      ...suites, "--keep-going",
      ...(options.plan ? ["--plan"] : ["--evidence", options.evidencePath, "--evidence-for", options.revision]),
    ]);
    if (code === 0 && !options.plan) {
      output.log("Offline photo-recovery browser checks passed for this exact revision.");
      output.log("This does not verify Expo sign-in, Staging upload access, or a physical iPhone.");
    }
    return code;
  } catch (error) {
    output.error(error.message);
    return 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = verifyPhotoRecoveryCandidate(process.argv.slice(2));
}
