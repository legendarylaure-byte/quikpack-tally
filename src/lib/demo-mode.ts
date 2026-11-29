// Demo fixtures are available in local development and on Vercel Preview only.
// Production never enables them, even if the public flag is set by mistake.
const publicFlag = process.env.NEXT_PUBLIC_DEMO_MODE === "true";
const onVercel = Boolean(process.env.VERCEL_ENV);

export const DEMO_MODE =
  process.env.NODE_ENV === "development" ||
  (publicFlag && process.env.VERCEL_ENV !== "production");

// Preview is fixture-first so a shared dev Firestore quota cannot blank the demo.
// Local development still reads Firestore first and only falls back on errors.
export const DEMO_FIXTURE_MODE = DEMO_MODE && onVercel && process.env.VERCEL_ENV === "preview";
