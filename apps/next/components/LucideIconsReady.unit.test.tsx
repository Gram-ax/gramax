import { render, screen } from "@testing-library/react";
import { Suspense } from "react";
import LucideIconsReady from "./LucideIconsReady";

jest.mock("@dynamicImports/lucide-icons", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: () => Promise.reject(new Error("Failed to fetch dynamically imported module")),
}));

describe("LucideIconsReady", () => {
	test("renders the page when the icon module fails to load", async () => {
		render(
			<Suspense>
				<LucideIconsReady>
					<p>page</p>
				</LucideIconsReady>
			</Suspense>,
		);

		expect(await screen.findByText("page")).toBeTruthy();
	});
});
