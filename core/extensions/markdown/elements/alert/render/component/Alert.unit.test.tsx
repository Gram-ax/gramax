import Alert from "@ext/markdown/elements/alert/render/component/Alert";
import { render } from "@testing-library/react";

jest.mock("@components/Atoms/Icon", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: () => null,
}));

const renderAlert = (type?: string) =>
	render(
		<Alert title="Важно" type={type}>
			текст
		</Alert>,
	).container.querySelector(".admonition");

describe("Alert", () => {
	it.each([
		["warning", "alert-warning"],
		["error", "alert-error"],
		[undefined, "alert-warning"],
		["info", "alert-warning"],
		["", "alert-warning"],
	])("type %p is styled as %s", (type, expected) => {
		expect(renderAlert(type).classList.contains(expected)).toBe(true);
	});
});
