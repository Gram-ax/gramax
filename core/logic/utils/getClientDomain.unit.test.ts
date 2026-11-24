/** @jest-environment-options {"url":"https://tauri.company.example/editor"} */
import { getExecutingEnvironment } from "@app/resolveModule/env";
import { getClientDomain } from "./getClientDomain";

jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "web"),
}));

beforeEach(() => jest.mocked(getExecutingEnvironment).mockReturnValue("web"));

test("keeps a browser domain that contains tauri", () => {
	expect(getClientDomain()).toBe("https://tauri.company.example");
});

test("uses the public editor for the desktop app origin", () => {
	jest.mocked(getExecutingEnvironment).mockReturnValue("tauri");
	expect(getClientDomain()).toBe("https://app.gram.ax");
});

test("keeps an explicit editor URL on desktop", () => {
	jest.mocked(getExecutingEnvironment).mockReturnValue("tauri");
	expect(getClientDomain("https://editor.example/subpath/")).toBe("https://editor.example/subpath");
});
