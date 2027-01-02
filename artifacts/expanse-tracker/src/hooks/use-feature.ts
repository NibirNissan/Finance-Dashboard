import { useLocalUser } from "@/hooks/use-local-user";
import type { PaidFeature } from "@/hooks/use-local-user";

/** Whether the signed-in person may use a paid feature. The server decides; this only shapes the page. */
export function useFeature(feature: PaidFeature): boolean {
  const { user } = useLocalUser();
  return user?.features[feature] ?? false;
}
