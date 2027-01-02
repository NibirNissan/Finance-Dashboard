import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { siteFrom } from "@/lib/site";
import type { Site } from "@/lib/site";

const BASE_URL = import.meta.env.BASE_URL.replace(/\/$/, "");
const STORAGE_KEY = "expanse-site";

export interface PublicSettings {
  announcementText: string;
  isAnnouncementActive: boolean;
  allowRegistrations: boolean;
  bkashNumber: string;
  nagadNumber: string;
  lockedFeatures: string[];
  site: Partial<Site>;
}

/** The last answer on this device, so the chosen colors are there from the first paint. */
function remembered(): PublicSettings | undefined {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "") as PublicSettings;
  } catch {
    return undefined;
  }
}

export function usePublicSettings() {
  return useQuery<PublicSettings>({
    queryKey: ["public-settings"],
    queryFn: async () => {
      const response = await fetch(`${BASE_URL}/api/settings`);
      if (!response.ok) throw new Error(`Settings fetch failed: ${response.status}`);
      const settings = (await response.json()) as PublicSettings;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
      } catch {
        /* Private browsing: the built-in look shows for a moment instead. */
      }
      return settings;
    },
    placeholderData: remembered,
    staleTime: 30_000,
  });
}

/** Wording and colors, with the admin's changes applied. */
export function useSite(): Site {
  const saved = usePublicSettings().data?.site;
  return useMemo(() => siteFrom(saved), [saved]);
}
