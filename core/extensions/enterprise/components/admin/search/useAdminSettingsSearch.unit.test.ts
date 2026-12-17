import t from "@ext/localization/locale/translate";
import { renderHook } from "@testing-library/react";
import type { AdminFieldSettingId } from "./adminSettingsRegistry";
import { useAdminSettingsSearch } from "./useAdminSettingsSearch";

const RATING_FIELDS: AdminFieldSettingId[] = [
	"feedback.rating.yes-no",
	"feedback.rating.explain-up-to",
	"feedback.rating.explain-at-no",
];

/** The rating settings the search finds, each by its own title. */
const foundRatingFields = (feedbackEnabled: boolean, ratingScale: boolean) =>
	RATING_FIELDS.filter((id) => {
		const { result } = renderHook(() =>
			useAdminSettingsSearch({
				query: t(`enterprise.admin.${id}` as never),
				onQueryChange: jest.fn(),
				tryNavigate: jest.fn(),
				availability: {
					suggestionsEnabled: true,
					guestsEnabled: true,
					lfsAuto: false,
					feedbackEnabled,
					ratingScale,
				},
			}),
		);
		return result.current.results.some((found) => found.id === id);
	});

describe("admin settings search", () => {
	test("finds no rating settings while the feedback module is off, as its page shows none", () => {
		expect(foundRatingFields(false, true)).toEqual([]);
	});

	test("finds the rating settings the page shows for the rating kind chosen", () => {
		expect(foundRatingFields(true, true)).toEqual(["feedback.rating.yes-no", "feedback.rating.explain-up-to"]);
		expect(foundRatingFields(true, false)).toEqual(["feedback.rating.yes-no", "feedback.rating.explain-at-no"]);
	});
});
