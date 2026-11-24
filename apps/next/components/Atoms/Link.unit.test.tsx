import { render } from "@testing-library/react";
import NextLink from "./Link";

jest.mock("next/link", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ES module mock marker
	__esModule: true,
	default: ({ href, children }: { href: string; children: unknown }) =>
		jest.requireActual("react").createElement("a", { href }, children),
}));

const renderLink = (pathname: string) =>
	render(<NextLink href={{ pathname }}>item</NextLink>).container.querySelector("a");

describe("NextLink", () => {
	it("decodes an encoded pathname", () => {
		expect(renderLink("/catalog/%D1%81%D1%82%D0%B0%D1%82%D1%8C%D1%8F").getAttribute("href")).toBe(
			"/catalog/статья",
		);
	});

	it("renders a pathname with a raw percent sign instead of throwing URIError", () => {
		const link = renderLink("/catalog/100%-ready");
		expect(decodeURIComponent(link.getAttribute("href"))).toBe("/catalog/100%-ready");
	});

	it("keeps encoded sequences next to a raw percent sign", () => {
		const link = renderLink("/catalog/100%-ready/%D1%81%D1%82%D0%B0%D1%82%D1%8C%D1%8F");
		expect(decodeURIComponent(link.getAttribute("href"))).toBe("/catalog/100%-ready/статья");
	});
});
