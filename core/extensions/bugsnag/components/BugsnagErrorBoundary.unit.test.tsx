import type PageDataContext from "@core/Context/PageDataContext";
import BugsnagErrorBoundary from "@ext/bugsnag/components/BugsnagErrorBoundary";
import { render, screen } from "@testing-library/react";
import { useEffect } from "react";

jest.mock("@ext/bugsnag/logic/sendBug", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: jest.fn(),
}));

const context = { conf: { bugsnagApiKey: null } } as unknown as PageDataContext;

let mounts = 0;

const Article = ({ broken }: { broken: boolean }) => {
	useEffect(() => {
		mounts++;
	}, []);
	if (broken) throw new Error("Cannot read properties of null (reading 'x')");
	return <p>article</p>;
};

const renderBoundary = (broken: boolean, resetKey: string) => (
	<BugsnagErrorBoundary context={context} environment="docportal" resetKey={resetKey}>
		<Article broken={broken} />
	</BugsnagErrorBoundary>
);

describe("BugsnagErrorBoundary", () => {
	beforeEach(() => {
		mounts = 0;
		jest.spyOn(console, "error").mockImplementation(() => {});
	});

	afterEach(() => jest.restoreAllMocks());

	it("shows the error instead of rendering the crashed tree again", async () => {
		render(renderBoundary(true, "/broken"));

		expect(await screen.findByRole("alert")).toBeTruthy();
		expect(screen.queryByText("Cannot read properties of null (reading 'x')")).toBeNull();
		expect(screen.queryByText("article")).toBeNull();
		expect(mounts).toBe(0);
	});

	it("renders the children again once the page changes", async () => {
		const { rerender } = render(renderBoundary(true, "/broken"));
		await screen.findByRole("alert");

		rerender(renderBoundary(false, "/next"));

		expect(await screen.findByText("article")).toBeTruthy();
		expect(mounts).toBe(1);
	});
});
