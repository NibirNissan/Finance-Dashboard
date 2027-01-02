import { z } from "zod";

const line = (max: number) => z.string().trim().max(max);
const color = z.string().regex(/^(#[0-9a-fA-F]{6})?$/, "Pick a color like #253b4c");

/**
 * What the admin panel can change about the look and wording of the site.
 * An empty value keeps the built-in one, which lives in the web app's lib/site.ts.
 */
export const SiteBody = z.object({
  brandName: line(40),
  buttonColor: color,
  accentColor: color,
  pageColor: color,
  heroBadge: line(80),
  heroTitle: line(80),
  heroHighlight: line(80),
  heroText: line(400),
  heroButton: line(40),
  featuresTitle: line(120),
  features: z.array(z.object({ title: line(60), text: line(240) })).max(6),
  showFeatures: z.boolean(),
  showPreview: z.boolean(),
  showSteps: z.boolean(),
  footerText: line(200),
  pricingTitle: line(80),
  pricingText: line(300),
  freeName: line(40),
  freeFeatures: z.array(line(120)).max(12),
  paymentNote: line(400),
  supportContact: line(120),
}).partial();
