/** @jest-environment node */
import { isDocportal } from "@app/resolveModule/env";
import { createBlobUrl } from "./util";

jest.mock("@app/resolveModule/env", () => ({ isDocportal: jest.fn() }));

const SCRIPT = `import { x } from "@gramax/sdk/events";`;

const sdkUrlFor = (cwd: string, docportal: boolean) => {
	jest.spyOn(process, "cwd").mockReturnValue(cwd);
	(isDocportal as jest.Mock).mockReturnValue(docportal);
	const dataUrl = createBlobUrl(SCRIPT);
	return decodeURIComponent(dataUrl.slice(dataUrl.indexOf(",") + 1));
};

describe("createBlobUrl on the server", () => {
	// Without a `window` the function takes its server branch, the one under test.
	const { window: browserWindow } = global as { window?: unknown };
	beforeEach(() => {
		delete (global as { window?: unknown }).window;
	});
	afterEach(() => {
		(global as { window?: unknown }).window = browserWindow;
		jest.restoreAllMocks();
	});

	it("points the SDK at dist/plugins in the portal, whatever the folder it runs from is called", () => {
		expect(sdkUrlFor("/tmp/gx-docportal-runtime-1", true)).toContain(
			'"file:////tmp/gx-docportal-runtime-1/dist/plugins/sdk.js"',
		);
		expect(sdkUrlFor("/app/apps/docportal", true)).toContain('"file:////app/apps/docportal/dist/plugins/sdk.js"');
	});

	it("points the SDK at core/public/plugins on the other servers", () => {
		expect(sdkUrlFor("/repo", false)).toContain('"file:////repo/core/public/plugins/sdk.js"');
	});
});
