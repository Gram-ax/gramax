import { EventBoundary } from "@components/EventBoundary";
import { render, screen } from "@testing-library/react";

const mockMounts: string[] = [];
jest.mock("@ext/enterprise/events/GesEvents", () => ({
	GesEvents: () => {
		const { useEffect } = require("react");
		useEffect(() => {
			mockMounts.push("ges");
			return () => mockMounts.push("ges cleanup");
		}, []);
		return <div data-event>ges</div>;
	},
}));
jest.mock("@ext/enterprise/notifications/center/components/NotificationCenter", () => ({
	NotificationCenter: () => {
		const { useEffect } = require("react");
		useEffect(() => {
			mockMounts.push("notifications");
			return () => mockMounts.push("notifications cleanup");
		}, []);
		return <div data-event>notifications</div>;
	},
}));

describe("EventBoundary", () => {
	beforeEach(() => {
		mockMounts.length = 0;
	});

	test("disabled admin boundary keeps its content without initializing reader events", () => {
		render(
			<EventBoundary disabled platform="docportal">
				<span>Admin</span>
			</EventBoundary>,
		);
		expect(screen.getByText("Admin")).toBeTruthy();
		expect(mockMounts).toEqual([]);
	});
	test.each([
		["web", ["ges", "notifications"]],
		["tauri", ["ges", "notifications"]],
		["docportal", ["notifications", "ges"]],
		["static", ["notifications"]],
	] as const)("preserves initialization and cleanup on %s", (platform, expected) => {
		const { rerender, unmount } = render(
			<EventBoundary platform={platform}>
				<span>page</span>
			</EventBoundary>,
		);
		expect(mockMounts).toEqual(expected);
		expect(screen.getByText("page")).toBeTruthy();
		rerender(
			<EventBoundary platform={platform}>
				<span>updated page</span>
			</EventBoundary>,
		);
		expect(mockMounts).toEqual(expected);
		unmount();
		expect(mockMounts.filter((event) => event.endsWith(" cleanup")).sort()).toEqual(
			expected.map((event) => `${event} cleanup`).sort(),
		);
	});
});
