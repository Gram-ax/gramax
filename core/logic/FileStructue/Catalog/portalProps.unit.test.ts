import { resolvePortalProps, toPortalProps } from "./portalProps";

describe("resolvePortalProps", () => {
	test.each([undefined, null, {}, 5, "off", ["rating"]])("treats %p as everything on", (props) => {
		expect(resolvePortalProps(props)).toEqual({ rating: true, comments: true, download: true });
	});

	test("reads only a literal false as off", () => {
		expect(resolvePortalProps({ rating: false, comments: "no", download: 0 })).toEqual({
			rating: false,
			comments: true,
			download: true,
		});
	});
});

describe("toPortalProps", () => {
	test("writes nothing when everything is on", () => {
		expect(toPortalProps({ rating: true, comments: true, download: true })).toBeNull();
	});

	test("writes only the switches that are off", () => {
		expect(toPortalProps({ rating: false, comments: true, download: false })).toEqual({
			rating: false,
			download: false,
		});
	});

	test("round-trips through the reader", () => {
		const settings = { rating: true, comments: false, download: true };

		expect(resolvePortalProps(toPortalProps(settings))).toEqual(settings);
	});
});

describe("toPortalProps keeps what it does not know", () => {
	test("leaves unknown keys of the stored group in place", () => {
		const everythingOn = { rating: true, comments: true, download: true };

		expect(toPortalProps(everythingOn, { future: "x", rating: false })).toEqual({ future: "x" });
	});

	test("lets the form win over the stored value of a known key", () => {
		expect(toPortalProps({ rating: true, comments: false, download: true }, { rating: false, extra: 1 })).toEqual({
			extra: 1,
			comments: false,
		});
	});

	test.each([undefined, null, 5, "off"])("ignores a stored group of %p", (stored) => {
		expect(toPortalProps({ rating: false, comments: true, download: true }, stored)).toEqual({ rating: false });
	});
});
