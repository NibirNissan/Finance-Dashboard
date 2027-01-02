import type { NextFunction, Request, Response } from "express";
import { PAID_FEATURES, featureUnlocked } from "./plans";
import type { PaidFeature, PlanHolder } from "./plans";
import { getSettings } from "./settings";

/** Whether this person may use a paid feature right now. */
export async function hasFeature(user: PlanHolder, feature: PaidFeature): Promise<boolean> {
  return (await featuresOf(user))[feature];
}

export async function featuresOf(user: PlanHolder): Promise<Record<PaidFeature, boolean>> {
  const { lockedFeatures } = await getSettings();
  return Object.fromEntries(
    PAID_FEATURES.map((feature) => [feature, featureUnlocked(user, feature, lockedFeatures)]),
  ) as Record<PaidFeature, boolean>;
}

/** Goes after requireAuth. */
export function requireFeature(feature: PaidFeature) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    if (await hasFeature(req.localUser!, feature)) {
      next();
      return;
    }
    res.status(402).json({ error: "This needs a paid plan", code: "upgrade_required", feature });
  };
}
