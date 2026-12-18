// Expo's static config remains the default developer experience. Only the
// explicit iOS beta profiles apply this release-preparation guard.
const betaProfiles = {
  "ios-simulator": "simulator",
  "ios-testflight": "testflight",
};

function invalid(message) {
  throw new Error(`PENCHANT iOS beta config: ${message}`);
}

function isClientKey(key, ref) {
  if (typeof key !== "string") return false;
  if (/^sb_publishable_[A-Za-z0-9_-]{16,}$/.test(key)) return true;
  const parts = key.split(".");
  if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) return false;
  try {
    const payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    return payload.role === "anon" && payload.ref === ref;
  } catch {
    return false;
  }
}

module.exports = ({ config }) => {
  const env = process.env;
  const mode = env.PENCHANT_IOS_BETA_MODE;
  const profile = env.EAS_BUILD_PROFILE;
  if (Object.hasOwn(betaProfiles, profile) && betaProfiles[profile] !== mode) {
    invalid("the EAS build profile and PENCHANT_IOS_BETA_MODE must agree.");
  }
  if (!mode) return config;
  if (mode !== "simulator" && mode !== "testflight") {
    invalid("PENCHANT_IOS_BETA_MODE must be simulator or testflight.");
  }
  if (env.EXPO_NO_DOTENV !== "1") invalid("set EXPO_NO_DOTENV=1 to ignore local .env files.");
  if (env.EAS_BUILD_PLATFORM && env.EAS_BUILD_PLATFORM !== "ios") {
    invalid("the beta profiles are iOS only.");
  }

  const projectId = env.PENCHANT_IOS_BETA_EAS_PROJECT_ID;
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(projectId ?? "")) {
    invalid("set PENCHANT_IOS_BETA_EAS_PROJECT_ID to your verified Expo project UUID.");
  }
  if (config.extra?.eas?.projectId && config.extra.eas.projectId !== projectId) {
    invalid("the existing Expo project ID does not match the designated beta project.");
  }
  const bundleIdentifier = env.PENCHANT_IOS_BETA_BUNDLE_IDENTIFIER;
  if (!/^[A-Za-z][A-Za-z0-9-]*(?:\.[A-Za-z][A-Za-z0-9-]*){2,}$/.test(bundleIdentifier ?? "")) {
    invalid("set PENCHANT_IOS_BETA_BUNDLE_IDENTIFIER to the owner-approved iOS bundle ID.");
  }
  if (config.ios?.bundleIdentifier && config.ios.bundleIdentifier !== bundleIdentifier) {
    invalid("the existing iOS bundle identifier does not match the designated beta identity.");
  }

  const buildNumber = env.PENCHANT_IOS_BETA_BUILD_NUMBER;
  if (!/^[1-9][0-9]{0,3}$/.test(buildNumber ?? "")) {
    invalid("set PENCHANT_IOS_BETA_BUILD_NUMBER to an integer from 1 to 9999.");
  }
  const stagingRef = env.PENCHANT_IOS_BETA_STAGING_SUPABASE_REF;
  if (!/^[a-z0-9]{20}$/.test(stagingRef ?? "")) {
    invalid("set PENCHANT_IOS_BETA_STAGING_SUPABASE_REF to the designated staging project ref.");
  }
  const expectedUrl = `https://${stagingRef}.supabase.co`;
  if (![expectedUrl, expectedUrl + "/"].includes(env.EXPO_PUBLIC_SUPABASE_URL)) {
    invalid("EXPO_PUBLIC_SUPABASE_URL must match the designated staging project.");
  }
  if (env.SUPABASE_SERVICE_ROLE_KEY || env.EXPO_PUBLIC_SUPABASE_SERVICE_ROLE_KEY) {
    invalid("server-only Supabase credentials must not be set for an iOS beta build.");
  }
  if (!isClientKey(env.EXPO_PUBLIC_SUPABASE_ANON_KEY, stagingRef)) {
    invalid("use the staging project's publishable key or matching legacy anon key.");
  }

  return {
    ...config,
    ios: { ...config.ios, bundleIdentifier, buildNumber },
    extra: { ...config.extra, eas: { ...config.extra?.eas, projectId } },
  };
};
