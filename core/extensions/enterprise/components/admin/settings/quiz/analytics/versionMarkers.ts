import { dayKey } from "./series";
import type { FormVersion } from "./types";

export type VersionMarker = { index: number; number: number };

export const versionMarkers = (versions: FormVersion[], days: string[]): VersionMarker[] =>
	versions.slice(1).flatMap((version) => {
		const index = days.indexOf(dayKey(version.firstAnswerAt));
		return index < 0 ? [] : [{ index, number: version.index + 1 }];
	});
