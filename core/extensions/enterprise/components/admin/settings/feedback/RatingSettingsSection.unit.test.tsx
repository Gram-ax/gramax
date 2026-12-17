import type { RatingSettings } from "@ext/enterprise/feedback/logic/articleRating";
import t from "@ext/localization/locale/translate";
import { fireEvent, render, screen } from "@testing-library/react";
import { RatingSettingsSection } from "./RatingSettingsSection";

const show = (rating: RatingSettings) => {
	const onChange = jest.fn();
	const { container } = render(<RatingSettingsSection disabled={false} onChange={onChange} rating={rating} />);
	return { onChange, container };
};

const stars = (container: HTMLElement) =>
	Array.from(container.querySelectorAll<HTMLButtonElement>("[role=slider] button"));

describe("rating settings of the workspace", () => {
	test("switch the kind with one switch, each kind starting with its own threshold", () => {
		const { onChange } = show({ kind: "scale", explainUpTo: 2 });

		fireEvent.click(screen.getByRole("switch", { name: t("enterprise.admin.feedback.rating.yes-no") }));

		expect(onChange).toHaveBeenCalledWith({ kind: "yes-no", explainUpTo: 0 });
	});

	test("take the threshold of the scale from a row of marks: a mark asks at it and below, the chosen mark again asks nobody", () => {
		const { onChange, container } = show({ kind: "scale", explainUpTo: 2 });
		expect(stars(container)).toHaveLength(5);

		fireEvent.click(stars(container)[3]);
		fireEvent.click(stars(container)[1]);

		expect(onChange.mock.calls).toEqual([
			[{ kind: "scale", explainUpTo: 4 }],
			[{ kind: "scale", explainUpTo: null }],
		]);
	});

	test("ask after a “No” by a switch", () => {
		const { onChange } = show({ kind: "yes-no", explainUpTo: 0 });

		fireEvent.click(screen.getByRole("switch", { name: t("enterprise.admin.feedback.rating.explain-at-no") }));

		expect(onChange).toHaveBeenCalledWith({ kind: "yes-no", explainUpTo: null });
		expect(screen.queryByRole("slider")).toBeNull();
	});
});
