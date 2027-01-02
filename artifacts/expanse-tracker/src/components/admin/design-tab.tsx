import { useState } from "react";
import type { ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { adminApi } from "@/components/admin/admin-api";
import { AdminSwitch } from "@/components/admin/switch";
import { toast } from "@/hooks/use-toast";
import { BUILT_IN_COLORS, DEFAULT_SITE, siteFrom } from "@/lib/site";
import type { Site } from "@/lib/site";
import { LandingPage } from "@/pages/landing";

const COLORS = [
  { key: "buttonColor", label: "Main color", hint: "Buttons and the side menu" },
  { key: "accentColor", label: "Accent color", hint: "Highlights and small details" },
  { key: "pageColor", label: "Background", hint: "Behind everything" },
] as const;

const input = "mt-1.5 w-full rounded-lg border border-stone-200 bg-white px-3 py-2.5 text-sm font-normal focus:border-stone-400 focus:outline-none";

export function DesignTab() {
  const { data, isError } = useQuery({
    queryKey: ["admin-settings"],
    queryFn: () => adminApi<{ site: Partial<Site> }>("/settings"),
  });
  if (isError) return <p className="py-16 text-center text-sm text-stone-500">Couldn’t load the design. Reload the page to try again.</p>;
  if (!data) return <p className="py-16 text-center text-sm text-stone-500">Loading…</p>;
  return <DesignForm saved={siteFrom(data.site)} />;
}

function DesignForm({ saved }: { saved: Site }) {
  const qc = useQueryClient();
  const [draft, setDraft] = useState(saved);
  const set = <K extends keyof Site>(key: K, value: Site[K]) => setDraft((before) => ({ ...before, [key]: value }));

  const save = useMutation({
    mutationFn: (site: Site) =>
      adminApi<{ site: Partial<Site> }>("/settings", "PATCH", {
        site: { ...site, freeFeatures: site.freeFeatures.filter((text) => text.trim()), features: site.features.filter(({ title }) => title.trim()) },
      }),
    onSuccess: ({ site }) => {
      setDraft(siteFrom(site));
      void qc.invalidateQueries({ queryKey: ["admin-settings"] });
      void qc.invalidateQueries({ queryKey: ["public-settings"] });
      void qc.invalidateQueries({ queryKey: ["admin-logs"] });
      toast({ title: "Design saved", description: "Everyone sees it the next time they open the site." });
    },
    onError: (error: Error) => toast({ title: "Couldn’t save the design", description: error.message, variant: "destructive" }),
  });

  const text = (key: { [K in keyof Site]: Site[K] extends string ? K : never }[keyof Site], label: string, max: number, long = false) => (
    <label className="block text-sm font-medium text-stone-800">
      {label}
      {long
        ? <textarea rows={3} maxLength={max} value={draft[key]} onChange={(event) => set(key, event.target.value)} placeholder={DEFAULT_SITE[key]} className={input} />
        : <input maxLength={max} value={draft[key]} onChange={(event) => set(key, event.target.value)} placeholder={DEFAULT_SITE[key]} data-testid={`design-${key}`} className={input} />}
    </label>
  );

  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,24rem)_minmax(0,1fr)]">
      <form onSubmit={(event) => { event.preventDefault(); save.mutate(draft); }} className="space-y-4">
        <Group title="Name and colors">
          {text("brandName", "App name", 40)}
          <div className="grid gap-3">
            {COLORS.map(({ key, label, hint }) => (
              <div key={key} className="flex items-center gap-3">
                <input type="color" aria-label={label} value={draft[key] || BUILT_IN_COLORS[key]} onChange={(event) => set(key, event.target.value)} className="size-11 shrink-0 cursor-pointer rounded-lg border border-stone-200 bg-white p-1" />
                <p className="flex-1 text-sm text-stone-800">{label}<span className="block text-xs text-stone-500">{hint}</span></p>
                {draft[key] && <button type="button" onClick={() => set(key, "")} className="h-11 px-2 text-xs font-medium text-stone-600 underline underline-offset-4">Undo</button>}
              </div>
            ))}
          </div>
          <p className="text-xs text-stone-500">A main color too pale for white text is darkened by itself. Inside the app, colors change the Light look only. Dark, Ember and Orchid keep their own.</p>
        </Group>

        <Group title="Home page">
          {text("heroBadge", "Small line on top", 80)}
          {text("heroTitle", "Headline", 80)}
          {text("heroHighlight", "Headline, colored part", 80)}
          {text("heroText", "Text under the headline", 400, true)}
          {text("heroButton", "Button", 40)}
          {text("footerText", "Line at the bottom", 200)}
          <div>
            <AdminSwitch on={draft.showFeatures} onChange={(on) => set("showFeatures", on)} label="Show the feature cards" />
            <AdminSwitch on={draft.showPreview} onChange={(on) => set("showPreview", on)} label="Show the live preview part" />
            <AdminSwitch on={draft.showSteps} onChange={(on) => set("showSteps", on)} label="Show “How it works”" />
          </div>
        </Group>

        {draft.showFeatures && (
          <Group title="Feature cards">
            {text("featuresTitle", "Heading", 120)}
            {draft.features.map((feature, index) => {
              const change = (part: Partial<typeof feature>) => set("features", draft.features.map((item, at) => (at === index ? { ...item, ...part } : item)));
              return (
                <div key={index} className="rounded-xl border border-stone-200 p-3">
                  <div className="flex items-end gap-2">
                    <label className="flex-1 text-sm font-medium text-stone-800">Card {index + 1}<input maxLength={60} value={feature.title} onChange={(event) => change({ title: event.target.value })} className={input} /></label>
                    <button type="button" aria-label={`Remove card ${index + 1}`} disabled={draft.features.length === 1} onClick={() => set("features", draft.features.filter((_, at) => at !== index))} className="grid size-11 place-items-center rounded-lg text-stone-500 hover:bg-stone-100 disabled:opacity-30"><Trash2 size={16} /></button>
                  </div>
                  <textarea aria-label={`Text of card ${index + 1}`} rows={2} maxLength={240} value={feature.text} onChange={(event) => change({ text: event.target.value })} className={input} />
                </div>
              );
            })}
            {draft.features.length < 6 && (
              <button type="button" onClick={() => set("features", [...draft.features, { title: "", text: "" }])} className="flex h-11 items-center gap-2 text-sm font-medium text-stone-700"><Plus size={16} /> Add a card</button>
            )}
          </Group>
        )}

        <Group title="Pricing page">
          {text("pricingTitle", "Heading", 80)}
          {text("pricingText", "Text under it", 300, true)}
          {text("freeName", "Name of the free plan", 40)}
          <label className="block text-sm font-medium text-stone-800">
            What the free plan has, one per line
            <textarea rows={4} value={draft.freeFeatures.join("\n")} onChange={(event) => set("freeFeatures", event.target.value.split("\n"))} className={input} />
          </label>
          {text("paymentNote", "Extra note while paying (optional)", 400, true)}
          {text("supportContact", "Help contact, such as a WhatsApp number (optional)", 120)}
          <p className="text-xs text-stone-500">Prices and paid plans are in the Pricing tab.</p>
        </Group>

        <div className="sticky bottom-0 -mx-1 flex gap-3 bg-[#F5F0E8] px-1 py-3">
          <button type="button" onClick={() => setDraft(DEFAULT_SITE)} className="h-11 rounded-lg border border-stone-200 bg-white px-4 text-sm font-medium text-stone-700">Use built-in design</button>
          <button type="submit" disabled={save.isPending} data-testid="save-design" className="h-11 flex-1 rounded-lg bg-stone-900 text-sm font-semibold text-white disabled:opacity-60">{save.isPending ? "Saving…" : "Save design"}</button>
        </div>
      </form>

      <section className="lg:sticky lg:top-20">
        <h2 className="mb-3 text-sm font-medium text-stone-600">How the home page will look</h2>
        <div inert data-testid="design-preview" className="h-[70vh] overflow-y-auto rounded-2xl border border-stone-200 bg-white">
          <div style={{ zoom: 0.55 }}><LandingPage site={siteFrom(draft)} /></div>
        </div>
      </section>
    </div>
  );
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="space-y-4 rounded-2xl border border-stone-200 bg-white p-5">
      <legend className="sr-only">{title}</legend>
      <h2 aria-hidden className="font-semibold text-stone-900">{title}</h2>
      {children}
    </fieldset>
  );
}
