import { type ConflictRegion, scanConflictRegions, sideText } from "./conflictMarkers";

export interface GitConflictSides {
	raw: string;
	mine: string;
	mineLabel: string;
	incoming: string;
	incomingLabel: string;
	base?: string;
	baseLabel?: string;
}

const matchesMarkerLabel = (label: string, name: string): boolean => label === name || label.startsWith(`${name}:`);

export const isStashOrientation = (topLabel: string, bottomLabel: string): boolean =>
	matchesMarkerLabel(topLabel, "Updated upstream") && matchesMarkerLabel(bottomLabel, "Stashed changes");

/**
 * A stash replay writes the side that arrived on top and the reader's work below; a merge writes the
 * reader's own on top. The labels say which, and taking the halves by position would swap them.
 */
export const orientedSides = (region: ConflictRegion) =>
	isStashOrientation(region.topLabel, region.bottomLabel)
		? {
				incomingLabel: region.topLabel,
				incomingLines: region.topLines,
				mineLabel: region.bottomLabel,
				mineLines: region.bottomLines,
			}
		: {
				incomingLabel: region.bottomLabel,
				incomingLines: region.bottomLines,
				mineLabel: region.topLabel,
				mineLines: region.topLines,
			};

export const sidesOfRegion = (region: ConflictRegion, raw: string): GitConflictSides => {
	const { mineLines, mineLabel, incomingLines, incomingLabel } = orientedSides(region);

	return {
		incoming: sideText(incomingLines),
		incomingLabel,
		mine: sideText(mineLines),
		mineLabel,
		raw,
		...(region.baseLines === undefined ? {} : { base: sideText(region.baseLines), baseLabel: region.baseLabel }),
	};
};

export const parseGitConflict = (raw: string): GitConflictSides | null => {
	const [region, ...rest] = scanConflictRegions(raw);
	if (!region || rest.length) return null;
	if (region.start !== 0 || raw.slice(region.end).trim()) return null;

	return sidesOfRegion(region, raw);
};
