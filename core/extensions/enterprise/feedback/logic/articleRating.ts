import { type PortalSettings, resolvePortalProps } from "@core/FileStructue/Catalog/portalProps";
import { hasPortalSettings } from "@ext/enterprise/feedback/logic/portalSettings";
import type { ModuleOptions } from "@ext/enterprise/types/UserSettings";

type RatingVisibilityInput = {
	gesUrl?: string;
	modules?: ModuleOptions;
	resolvedVersion?: unknown;
	portal?: unknown;
};

export const isFeatureOn = (
	feature: keyof PortalSettings,
	{ gesUrl, modules, resolvedVersion, portal }: RatingVisibilityInput,
) => hasPortalSettings({ gesUrl, modules }) && !resolvedVersion && resolvePortalProps(portal)[feature];

export const isArticleRatingOn = (input: RatingVisibilityInput): boolean => isFeatureOn("rating", input);

export const isArticleCommentsOn = (input: RatingVisibilityInput): boolean => isFeatureOn("comments", input);

/** How readers rate an article in the workspace: GES keeps the choice in its feedback settings. */
export type RatingKind = "scale" | "yes-no";

export interface RatingSettings {
	kind: RatingKind;
	/** A mark at or below it asks the reader what is wrong; null asks nobody. */
	explainUpTo: number | null;
}

/** The marks of each kind as GES stores them, lowest first: a no is 0 and a yes is 1. */
export const RATING_VALUES: Record<RatingKind, number[]> = { scale: [1, 2, 3, 4, 5], "yes-no": [0, 1] };

/** The threshold a new kind starts with. */
export const DEFAULT_EXPLAIN_UP_TO: Record<RatingKind, number> = { scale: 2, "yes-no": 0 };

/** The longest explanation of a low mark GES takes. */
export const REASON_MAX_LENGTH = 2000;

export const isRatingValue = (value: unknown): value is number =>
	typeof value === "number" && Object.values(RATING_VALUES).some((values) => values.includes(value));

export const asksWhy = ({ explainUpTo }: RatingSettings, value: number) => explainUpTo !== null && value <= explainUpTo;
