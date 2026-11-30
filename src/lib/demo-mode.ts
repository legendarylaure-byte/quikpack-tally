// Demo fixtures are available in local development and on Vercel Preview only.
// Production never enables them, even if the public flag is set by mistake.
const publicFlag = process.env.NEXT_PUBLIC_DEMO_MODE === "true";

export const DEMO_MODE =
  process.env.NODE_ENV === "development" ||
  (publicFlag && process.env.VERCEL_ENV !== "production");

// Interactive demos must read what they write. Preview reads dev Firestore first
// and only falls back to bundled fixtures on a real quota/read error.
export const DEMO_FIXTURE_MODE = false;
