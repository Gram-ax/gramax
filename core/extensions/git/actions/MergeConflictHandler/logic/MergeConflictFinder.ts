import { scanConflictRegions, sideText } from "@ext/markdown/elements/gitConflict/logic/conflictMarkers";

export interface MergeConflictData {
	/**
	 * Content after `<<<<<<<` and before `=======`. Can be empty.
	 */
	topText: string;

	/**
	 * Content after `=======` and before `>>>>>>>`. Can be empty.
	 */
	bottomText: string;

	/**
	 * Content between `|||||||` and `=======`, written only by a three-way conflict.
	 */
	baseText?: string;

	/**
	 * Revision of the top text. Example: `<<<<<<< HEAD`, top revision is `HEAD`. Can be empty.
	 */
	topRevision: string;

	/**
	 * Revision of the bottom text. Example: `>>>>>>> branch-name`, bottom revision is `branch-name`. Can be empty.
	 */
	bottomRevision: string;
}

export const findMergeConflict = (text: string): MergeConflictData[] =>
	scanConflictRegions(text).map((region) => ({
		bottomRevision: region.bottomLabel,
		bottomText: sideText(region.bottomLines),
		topRevision: region.topLabel,
		topText: sideText(region.topLines),
		...(region.baseLines === undefined ? {} : { baseText: sideText(region.baseLines) }),
	}));
