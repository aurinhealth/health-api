// Set AURIN_PUBLIC_LAUNCH_UTC once to the original public release (YYYY-MM-DDTHH:mm:ssZ).
// Never advance it for subsequent versions. Account creation is immutable across reinstalls.
export async function firstLight(env, userId) {
  const start = env.AURIN_PUBLIC_LAUNCH_UTC;
  if (!userId || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(start)) return false;
  const launch = Date.parse(start);
  if (!Number.isFinite(launch) || new Date(launch).toISOString() !== start.replace("Z", ".000Z")) return false;
  try {
    const row = await env.RAW_DB.prepare("SELECT created_at FROM users WHERE id=?").bind(userId).first();
    const created = row?.created_at;
    if (!created) return false;
    const joined = Date.parse(created.replace(" ", "T") + (/(Z|[+-]\d\d:\d\d)$/.test(created) ? "" : "Z"));
    return joined >= launch && joined < launch + 30 * 86400000;
  } catch {
    // A cosmetic entitlement must not prevent sign-in.
    return false;
  }
}
