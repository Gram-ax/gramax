import { fireEvent, render } from "@testing-library/react";
import Cut from "./Cut";

jest.mock("@ui-kit/Icon", () => ({ ...jest.requireActual("@ui-kit/Icon"), Icon: () => null }));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

describe.each([
	["block", false],
	["inline", true],
])("%s Cut", (_, isInline) => {
	test("marks itself collapsed while the text is hidden, so the anchor search knows the text is not in the DOM", () => {
		const { container } = render(
			<Cut expanded={false} isInline={isInline} text="Подробнее">
				секрет
			</Cut>,
		);

		expect(container.querySelector('[data-collapsed="true"]')).not.toBeNull();
		expect(container.textContent).not.toContain("секрет");

		fireEvent.click(container.querySelector(isInline ? "a" : ".admonition-heading"));

		expect(container.querySelector('[data-collapsed="true"]')).toBeNull();
		expect(container.textContent).toContain("секрет");
	});
});
