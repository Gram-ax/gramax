jest.mock("@app/resolveModule/env", () => ({
	...jest.requireActual("@app/resolveModule/env"),
	getExecutingEnvironment: jest.fn(() => "tauri"),
}));

const getExecutingEnvironment: jest.Mock = jest.requireMock("@app/resolveModule/env").getExecutingEnvironment;

import { getAgentMode } from "./agentMode";

describe("getAgentMode", () => {
	it("is read-only on docportal", () => {
		getExecutingEnvironment.mockReturnValue("docportal");
		expect(getAgentMode()).toBe("readOnly");
	});

	it("is full outside docportal", () => {
		getExecutingEnvironment.mockReturnValue("tauri");
		expect(getAgentMode()).toBe("full");
	});
});
