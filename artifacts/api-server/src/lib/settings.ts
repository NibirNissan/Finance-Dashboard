import { db, systemSettingsTable } from "@workspace/db";

/** The one settings row, created on first use. */
export async function getSettings() {
  const [settings] = await db.select().from(systemSettingsTable).limit(1);
  if (settings) return settings;
  const [created] = await db.insert(systemSettingsTable).values({}).returning();
  return created;
}
