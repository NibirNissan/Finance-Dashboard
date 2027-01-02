import { contrast, hslToken, mix, readableUnderWhite } from "./site-colors.ts";

/** Wording and colors the admin panel can change. */
export interface Site {
  brandName: string;
  /** Colors are "#rrggbb", or "" for the built-in look. */
  buttonColor: string;
  accentColor: string;
  pageColor: string;
  heroBadge: string;
  heroTitle: string;
  heroHighlight: string;
  heroText: string;
  heroButton: string;
  featuresTitle: string;
  features: { title: string; text: string }[];
  showFeatures: boolean;
  showPreview: boolean;
  showSteps: boolean;
  footerText: string;
  pricingTitle: string;
  pricingText: string;
  freeName: string;
  freeFeatures: string[];
  /** Shown to people while they pay. */
  paymentNote: string;
  /** A phone number, email or link for help with a payment. */
  supportContact: string;
}

export const DEFAULT_SITE: Site = {
  brandName: "Expense Tracker",
  buttonColor: "",
  accentColor: "",
  pageColor: "",
  heroBadge: "Personal finance, simplified",
  heroTitle: "Your money,",
  heroHighlight: "clearly.",
  heroText:
    "Log daily expenses, understand monthly spending patterns, and stay on top of recurring bills, all in one clean dashboard.",
  heroButton: "Start for free",
  featuresTitle: "Everything you need to understand your spending",
  features: [
    { title: "Quick Add", text: "Log any expense in under 10 seconds with our minimal entry form." },
    { title: "Live Totals", text: "Watch your monthly totals update in real time as you log expenses." },
    { title: "PDF Reports", text: "Download a clean PDF summary of any month at any time." },
  ],
  showFeatures: true,
  showPreview: true,
  showSteps: true,
  footerText: "Your personal finance, clearly tracked.",
  pricingTitle: "Choose your plan",
  pricingText: "Start free, and upgrade when you want income and family sharing too.",
  freeName: "Free",
  freeFeatures: ["Unlimited expenses", "Add by voice", "Monthly insights", "PDF reports"],
  paymentNote: "",
  supportContact: "",
};

/** The colors people see in the pickers while a color is left at its built-in value. */
export const BUILT_IN_COLORS = { buttonColor: "#253b4c", accentColor: "#f7c754", pageColor: "#f5f1ea" };

/** Blank wording falls back to the built-in one, so a cleared field never leaves a hole in a page. */
export function siteFrom(saved: Partial<Site> | undefined): Site {
  const filled = Object.entries(saved ?? {}).filter(
    ([, value]) => value !== "" && value !== null && !(Array.isArray(value) && value.length === 0),
  );
  return { ...DEFAULT_SITE, ...Object.fromEntries(filled) };
}

/** Recolors the public pages, which are drawn in Tailwind's stone and amber. Goes on their outermost element. */
export function publicPageVars(site: Site): Record<string, string> {
  const vars: Record<string, string> = {};
  if (site.pageColor) vars["--site-page"] = site.pageColor;
  if (site.buttonColor) {
    const button = readableUnderWhite(site.buttonColor);
    vars["--color-stone-900"] = button;
    vars["--color-stone-800"] = mix(button, "#ffffff", 0.12);
  }
  if (site.accentColor) {
    const accent = site.accentColor;
    vars["--color-amber-100"] = mix(accent, "#ffffff", 0.82);
    vars["--color-amber-200"] = mix(accent, "#ffffff", 0.6);
    vars["--color-amber-400"] = accent;
    vars["--color-amber-500"] = accent;
    vars["--color-amber-600"] = mix(accent, "#000000", 0.2);
    vars["--color-amber-800"] = mix(accent, "#000000", 0.6);
  }
  return vars;
}

/** Recolors the app's Light look. Dark, Ember and Orchid are complete designs and keep their own colors. */
export function appCss(site: Site): string {
  const tokens: Record<string, string> = {};
  if (site.pageColor) {
    tokens["--site-page"] = site.pageColor;
    tokens["--background"] = hslToken(site.pageColor);
  }
  if (site.buttonColor) {
    const button = readableUnderWhite(site.buttonColor);
    tokens["--primary"] = tokens["--sidebar"] = hslToken(button);
    tokens["--ring"] = hslToken(mix(button, "#ffffff", 0.2));
    tokens["--sidebar-accent"] = hslToken(mix(button, "#ffffff", 0.09));
    tokens["--sidebar-border"] = hslToken(mix(button, "#ffffff", 0.14));
  }
  if (site.accentColor) {
    const ink = contrast(site.accentColor, "#1c1917") >= 4.5 ? "#1c1917" : "#ffffff";
    tokens["--accent"] = tokens["--sidebar-primary"] = tokens["--sidebar-ring"] = hslToken(site.accentColor);
    tokens["--accent-foreground"] = tokens["--sidebar-primary-foreground"] = hslToken(ink);
  }
  const body = Object.entries(tokens).map(([name, value]) => `${name}:${value}`).join(";");
  return body && `:root:not(.dark){${body}}`;
}
