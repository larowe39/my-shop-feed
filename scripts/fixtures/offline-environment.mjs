// Keep hosted PENCHANT and Expo credentials/config out of local build children.
// Case-independent matching matters when a fixture is launched from Windows.
const HOSTED_OR_FLAGS = /^(?:EXPO_PUBLIC_|SUPABASE_|PENCHANT_STAGING_|PENCHANT_SMOKE_|EXPO_TOKEN$|EAS_TOKEN$)/i;
const TEMP_DIRECTORY = /^(?:TMPDIR|TMP|TEMP)$/i;

export function offlineFixtureParentEnvironment(base, { isolateTemp = false } = {}) {
  return Object.fromEntries(Object.entries(base).filter(([name]) =>
    !HOSTED_OR_FLAGS.test(name) && !(isolateTemp && TEMP_DIRECTORY.test(name)),
  ));
}
