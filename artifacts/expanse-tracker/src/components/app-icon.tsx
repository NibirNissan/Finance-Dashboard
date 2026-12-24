import { cn } from "@/lib/utils";

/** The same picture as the favicon and the installed app's icon. */
export const APP_ICON_URL = `${import.meta.env.BASE_URL}icons/icon-192.png`;

/** Decorative: the app's name is always written next to it. */
export function AppIcon({ className }: { className?: string }) {
  return (
    <img
      src={APP_ICON_URL}
      alt=""
      width={192}
      height={192}
      className={cn("size-9 shrink-0", className)}
    />
  );
}
