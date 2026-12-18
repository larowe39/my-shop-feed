import { PHOTO_CONTROL_EMAIL, PHOTO_FIXTURE_BUCKET, PHOTO_NAMES, buildPhotoCleanupPlan } from "./photo-cleanup-plan.mjs";
import { STAGING_ORIGIN, SYNTHETIC_EMAIL } from "./account-deletion-preview.mjs";

async function main(args) {
  if (args.length === 1 && args[0] === "--loopback") {
    const { exerciseLoopbackPhotoCleanup } = await import("../fixtures/photo-cleanup-loopback.mjs");
    const result = await exerciseLoopbackPhotoCleanup();
    console.log(JSON.stringify(result, null, 2));
    console.log("Synthetic loopback only. No hosted requests or cleanup were performed.");
    return;
  }

  if (args.length === 0 || (args.length === 1 && args[0] === "--plan")) {
    console.log(JSON.stringify({
      mode: "plan-only", stagingOrigin: STAGING_ORIGIN, bucket: PHOTO_FIXTURE_BUCKET,
      owner: SYNTHETIC_EMAIL, control: PHOTO_CONTROL_EMAIL, names: PHOTO_NAMES,
    }, null, 2));
    console.log("No credentials read and no network requests sent. Supply two recorded synthetic UUIDs to plan exact paths.");
    return;
  }

  if (args.length === 3 && args[0] === "--plan" &&
      args[1].startsWith("--owner-id=") && args[2].startsWith("--control-id=")) {
    console.log(JSON.stringify(buildPhotoCleanupPlan({
      ownerId: args[1].slice("--owner-id=".length),
      controlId: args[2].slice("--control-id=".length),
    }), null, 2));
    console.log("Plan only. No hosted commands are available.");
    return;
  }

  throw new Error("Use --plan (optionally with both synthetic UUIDs) or --loopback. Hosted actions are not supported.");
}

main(process.argv.slice(2)).catch((error) => {
  console.error(error instanceof Error ? error.message : "The synthetic photo test could not be verified.");
  process.exitCode = 1;
});
