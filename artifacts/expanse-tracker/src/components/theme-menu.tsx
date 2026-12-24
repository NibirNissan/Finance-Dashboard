import { useRef } from "react";
import { Check, Palette } from "lucide-react";
import * as MenuPrimitive from "@radix-ui/react-dropdown-menu";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { THEMES, useTheme } from "@/hooks/use-theme";
import type { ThemeId } from "@/hooks/use-theme";

export function ThemeMenu() {
  const { theme, changeTheme } = useTheme();
  const button = useRef<HTMLButtonElement>(null);

  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger
        ref={button}
        data-testid="button-theme"
        aria-label="Change theme"
        title="Change theme"
        className="grid size-10 shrink-0 place-items-center rounded-full border bg-card text-muted-foreground outline-none transition hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <Palette size={17} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-52 rounded-2xl bg-card p-1.5 text-foreground shadow-lg">
        <DropdownMenuRadioGroup value={theme} onValueChange={(next) => changeTheme(next as ThemeId, button.current)}>
          {THEMES.map(({ id, label, preview: [page, card, accent] }) => (
            <MenuPrimitive.RadioItem
              key={id}
              value={id}
              data-testid={`theme-${id}`}
              className="flex h-12 cursor-pointer select-none items-center gap-3 rounded-xl px-2 text-sm font-medium outline-none transition-colors focus:bg-muted"
            >
              <span aria-hidden className="flex h-8 w-11 shrink-0 items-end rounded-[6px] border p-1" style={{ backgroundColor: page }}>
                <span className="flex h-full w-full items-end gap-0.5 rounded-[3px] p-1" style={{ backgroundColor: card }}>
                  {["45%", "100%", "70%"].map((height) => (
                    <span key={height} className="flex-1 rounded-[1px]" style={{ height, backgroundColor: accent }} />
                  ))}
                </span>
              </span>
              <span className="flex-1">{label}</span>
              <MenuPrimitive.ItemIndicator><Check size={16} /></MenuPrimitive.ItemIndicator>
            </MenuPrimitive.RadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
