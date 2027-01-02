import { cn } from "@/lib/utils";

export function AdminSwitch({ on, onChange, label, hint }: { on: boolean; onChange: (on: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} onClick={() => onChange(!on)} className="flex min-h-11 w-full items-center gap-3 text-left">
      <span className={cn("flex h-6 w-10 shrink-0 items-center rounded-full px-0.5 transition-colors", on ? "bg-emerald-500" : "bg-stone-200")}>
        <span className={cn("size-5 rounded-full bg-white shadow transition-transform", on && "translate-x-4")} />
      </span>
      <span>
        <span className="block text-sm text-stone-800">{label}</span>
        {hint && <span className="block text-xs text-stone-500">{hint}</span>}
      </span>
    </button>
  );
}
