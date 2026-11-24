import { DEFAULT_RATING_ICON, getRatingIcon } from "./ratingIcons";

test("an unknown or missing icon falls back to the star", () => {
	expect(getRatingIcon(undefined)).toBe(DEFAULT_RATING_ICON);
	expect(getRatingIcon("library")).toBe(DEFAULT_RATING_ICON);
	expect(getRatingIcon("smile")).toBe(DEFAULT_RATING_ICON);
	expect(getRatingIcon("heart").code).toBe("heart");
});
