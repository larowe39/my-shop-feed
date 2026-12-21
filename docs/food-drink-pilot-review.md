# Food & Drink pilot: offline photo-discovery acceptance

Run `node scripts/pilot-regressions.mjs --group photoDiscoveryPilotAcceptance --plan`
to see the checks, then rerun without `--plan`. An exact build receipt requires
a clean checkout, an unused evidence path outside that checkout, and
`--evidence-for` set to the full Git commit. The runner uses synthetic browser
accounts and strips inherited hosted credentials and feature flags.

The group verifies that the category and Red Bull starter suggestions are off
by default, that a browser can recover from an incompatible file without
duplicate posting, that one explicitly published photo reaches another
synthetic viewer, and that the Discover wall preserves keyboard position.
The photo flow also covers pending visibility and the absence of a fabricated
retailer destination or canonical product ID.

These are application-level checks, not a database policy audit, a signed
native build, or verification on a physical iPhone. Do not enable the pilot in
a hosted environment based on these results alone. Independently verify the
designated environment and database read boundaries with permitted fixture
accounts. No storage permission or photo gateway changes are part of this
group.
