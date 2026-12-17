/** The zone offset of today, in hours: `timeFromUtc` shifts by it, not by the offset of the date it reads. */
const tz = new Date().getTimezoneOffset() / 60;

/**
 * How a merge request time from `open.yaml` (UTC without a zone, `2025-08-28 12:16:52`) becomes the client's `Date`.
 * Whoever compares a raw time with the client's must pass it through the same function.
 */
export const timeFromUtc = (time: Date | string) => {
	if (!time) return null;
	const utc = time instanceof Date ? new Date(time) : new Date(time.replace(" ", "T"));
	utc.setHours(utc.getHours() - tz);
	return utc;
};
