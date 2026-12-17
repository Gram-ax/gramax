import type { ComponentHealth } from "@ext/enterprise/types/SystemStatus";
import { render, screen } from "@testing-library/react";
import { MailSmtpStatus } from "./MailSmtpStatus";

let mockComponent: ComponentHealth | undefined;
let mockFailed = false;
jest.mock("../about/useComponentStatus", () => ({
	useComponentStatus: () => ({ snapshot: { components: mockComponent ? [mockComponent] : [] }, failed: mockFailed }),
}));
jest.mock("@components/Atoms/Date", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this exact ES module interop marker.
	__esModule: true,
	default: ({ date }: { date: string }) => <time dateTime={date}>{date}</time>,
}));
jest.mock("@ext/localization/locale/translate", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest uses this exact ES module interop marker.
	__esModule: true,
	default: (key: string) => key,
}));
jest.mock("@ui-kit/Alert", () => ({
	Alert: ({ children, role }: { children: React.ReactNode; role: string }) => <div role={role}>{children}</div>,
	AlertIcon: () => null,
	AlertTitle: ({ children }: { children: React.ReactNode }) => <h3>{children}</h3>,
	AlertDescription: ({ children }: { children: React.ReactNode }) => <p>{children}</p>,
}));

beforeEach(() => {
	mockComponent = undefined;
	mockFailed = false;
});

test.each(["authentication", "server", "connection", "tls", "timeout", "configuration", "unavailable"] as const)(
	"explains %s failures in the mail settings",
	(issue) => {
		mockComponent = { id: "smtp", status: "unhealthy", issue };
		render(<MailSmtpStatus />);
		expect(screen.getByRole("alert").textContent).toContain(`enterprise.admin.mail.issues.${issue}.hint`);
	},
);

test("does not present an expired authentication failure as a current result", () => {
	mockComponent = { id: "smtp", status: "stale", issue: "authentication" };
	const { container } = render(<MailSmtpStatus />);
	expect(container.childElementCount).toBe(0);
});

test("shows the server check time for a failure, unchanged by another poll", () => {
	const checkedAt = "2026-11-24T09:00:00.000Z";
	mockComponent = { id: "smtp", status: "unhealthy", checkedAt };
	const clock = jest.spyOn(Date, "now").mockReturnValue(Date.parse("2026-11-24T09:05:00Z"));
	try {
		const { rerender } = render(<MailSmtpStatus />);
		expect(screen.getByText(checkedAt).getAttribute("dateTime")).toBe(checkedAt);
		clock.mockReturnValue(Date.parse("2026-11-24T09:07:00Z"));
		rerender(<MailSmtpStatus />);
		expect(screen.getByText(checkedAt).getAttribute("dateTime")).toBe(checkedAt);
	} finally {
		clock.mockRestore();
	}
});

test.each(["healthy", "disabled", "initializing", "stale", "unknown", "degraded"] as const)(
	"hides the SMTP result when it is %s",
	(status) => {
		mockComponent = { id: "smtp", status, checkedAt: "2026-11-24T09:00:00.000Z" };
		const { container } = render(<MailSmtpStatus />);
		expect(container.childElementCount).toBe(0);
	},
);

test("hides the result while the first snapshot is loading", () => {
	const { container } = render(<MailSmtpStatus />);
	expect(container.childElementCount).toBe(0);
});

test("keeps the refresh error visible when the status request fails", () => {
	mockFailed = true;
	render(<MailSmtpStatus />);
	expect(screen.getByRole("status").textContent).toContain("enterprise.admin.about.refresh-error");
});

test("removes a previous failure after recovery", () => {
	mockComponent = { id: "smtp", status: "unhealthy", issue: "authentication" };
	const { container, rerender } = render(<MailSmtpStatus />);
	expect(screen.getByRole("alert").textContent).toContain("enterprise.admin.mail.issues.authentication.hint");
	mockComponent = { id: "smtp", status: "healthy" };
	rerender(<MailSmtpStatus />);
	expect(container.childElementCount).toBe(0);
});
