import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { askForCertificateApproval } from "../../browser/certificateApproval";
import { setChatState } from "../store/ChatStore";
import { CertificateApprovalMessage } from "./CertificateApprovalMessage";

test.each([
	["allow", true],
	["decline", false],
] as const)("handles %s in the chat that requested certificate approval", async (choice, approved) => {
	const sessionId = "certificate-test";
	const host = "files.example";
	setChatState({ activeSessionId: sessionId });
	const abort = new AbortController();
	const decision = askForCertificateApproval(sessionId, host, abort.signal);
	void decision.catch(() => {});
	const description = t("agent.certificate.description", { host });

	try {
		const { container } = render(<CertificateApprovalMessage />);
		const alert = within(container).getByRole("alert");
		expect(within(alert).getByText(t("agent.certificate.title"))).toBeTruthy();
		expect(alert.classList.contains("bg-secondary-bg")).toBe(true);
		expect(Array.from(alert.querySelectorAll("p"), (paragraph) => paragraph.textContent)).toEqual([description]);
		expect(within(alert).getByText(host).tagName).toBe("CODE");
		expect(screen.queryByRole("alertdialog")).toBeNull();

		act(() => setChatState({ activeSessionId: "another-chat" }));
		expect(screen.queryByRole("alert")).toBeNull();
		act(() => setChatState({ activeSessionId: sessionId }));

		fireEvent.click(screen.getByRole("button", { name: t(`agent.certificate.${choice}`) }));
		await expect(decision).resolves.toBe(approved);
		expect(screen.queryByRole("alert")).toBeNull();
	} finally {
		act(() => {
			abort.abort();
			setChatState({ activeSessionId: null });
		});
	}
});
