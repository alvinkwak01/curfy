// Blocking is device-local: it must not require joining the public board.
export const BLOCKED_PROFILES_KEY = "@curfy/blocked_profiles_v1";
type Store = { getItem(key: string): Promise<string | null>; setItem(key: string, value: string): Promise<void> };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export async function readBlockedProfiles(storage: Store): Promise<string[]> {
  const raw = await storage.getItem(BLOCKED_PROFILES_KEY);
  if (raw === null) return [];
  const value: unknown = JSON.parse(raw);
  if (!Array.isArray(value) || value.some(id => typeof id !== "string" || !uuid.test(id))) {
    throw new Error("Couldn't read blocked profiles. Please retry.");
  }
  return [...new Set(value as string[])];
}
export async function blockProfile(storage: Store, id: string): Promise<string[]> {
  if (!uuid.test(id)) throw new Error("Invalid profile.");
  const ids = [...new Set([...(await readBlockedProfiles(storage)), id])];
  const raw = JSON.stringify(ids);
  await storage.setItem(BLOCKED_PROFILES_KEY, raw);
  if (await storage.getItem(BLOCKED_PROFILES_KEY) !== raw) throw new Error("Couldn't save the block. Please retry.");
  return ids;
}
// Defense in depth for older profiles. The database enforces the same filter
// before future writes; reports cover language/context a word filter misses.
export function publicDisplayName(input: string): string {
  const name = input.normalize("NFKC").trim();
  const normalized = name.toLowerCase().replace(/[013457@$!]/g, c => ({"0":"o","1":"i","3":"e","4":"a","5":"s","7":"t","@":"a","$":"s","!":"i"}[c]!)).replace(/[^a-z]/g, "");
  if (!name || name.length > 40 || /[\p{Cc}\p{Cf}]/u.test(name) || /https?:|www\.|@/i.test(name) ||
      /(fuck|shit|^cunt$|nigg|faggot|killyourself|heilhitler)/.test(normalized)) return "Sleeper";
  return name;
}
export function reportEmailUrl(id: string): string {
  if (!uuid.test(id)) throw new Error("Invalid profile.");
  return `mailto:sleepingcurfy@gmail.com?subject=${encodeURIComponent("Curfy profile report")}&body=${encodeURIComponent(`Profile ID: ${id}\nReason: inappropriate public profile\n\nPlease describe the concern. Do not include passwords or private app selections.`)}`;
}
