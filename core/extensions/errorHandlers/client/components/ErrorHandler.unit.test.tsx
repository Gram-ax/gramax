import { fireEvent, render, screen } from "@testing-library/react";
import React, { type ReactElement } from "react";
import ErrorHandler, { type ErrorHandlerProps } from "./ErrorHandler";

jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: (key: string) => key,
}));

jest.mock("@ext/bugsnag/logic/sendBug", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));

jest.mock("@core-ui/ContextServices/PageDataContext", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { value: undefined },
}));

class TestErrorHandler extends ErrorHandler {
	override renderError(): ReactElement {
		return React.createElement("div", null, "render error");
	}
}

describe("ErrorHandler", () => {
	test("clears a captured error when its reset key changes", () => {
		const previousProps: ErrorHandlerProps = { children: null, resetKey: "first" };
		const handler = new TestErrorHandler({ children: null, resetKey: "second" });
		handler.state = { error: new Error("failed article") };
		const setState = jest.spyOn(handler, "setState").mockImplementation(() => undefined);

		handler.componentDidUpdate(previousProps);

		expect(setState).toHaveBeenCalledWith({ error: null });
	});
});

const Broken = ({ error }: { error: Error }) => {
	throw error;
};

const renderBoundary = (error: Error) => {
	// React and jsdom report an error a boundary caught; the test expects it.
	jest.spyOn(console, "error").mockImplementation(() => undefined);
	window.addEventListener("error", (event) => event.preventDefault(), { once: true });
	render(
		<ErrorHandler>
			<Broken error={error} />
		</ErrorHandler>,
	);
};

describe("ErrorHandler fallback", () => {
	test("shows its own text, and the caught error only under the technical details", () => {
		renderBoundary(new Error("cannot read catalog: nothing at '.workspace/tools'"));

		expect(screen.getByText("app.error.command-failed.body")).toBeTruthy();
		expect(screen.queryByText(/cannot read catalog/)).toBeNull();

		fireEvent.click(screen.getByText("technical-details"));
		expect(screen.getByText(/cannot read catalog: nothing at '.workspace\/tools'/)).toBeTruthy();
	});

	test("keeps the message of a caught error that has no stack", () => {
		renderBoundary(Object.assign(new Error("no stack here"), { stack: undefined }));

		fireEvent.click(screen.getByText("technical-details"));
		expect(screen.getByText(/Message: no stack here/)).toBeTruthy();
	});
});
