import { fireEvent, render, screen } from "@testing-library/react";
import { isOrganizationSwitchRefusal, OrganizationSwitchRefusalModal } from "./OrganizationSwitchRefusalModal";

jest.unmock("ics-ui-kit/components/dialog");
jest.mock("@ext/localization/locale/translate", () => (key: string) => key);

describe("OrganizationSwitchRefusalModal", () => {
	it.each([
		["forbidden", "enterprise-cloud.organization-access-denied.title"],
		["unauthorized", "enterprise-cloud.session-expired.title"],
	] as const)("shows the %s refusal and closes on OK", (reason, title) => {
		const onClose = jest.fn();
		render(<OrganizationSwitchRefusalModal onClose={onClose} reason={reason} />);

		expect(screen.getByText(title)).toBeTruthy();

		fireEvent.click(screen.getByText("ok"));

		expect(onClose).toHaveBeenCalledTimes(1);
	});

	it.each([
		["forbidden", true],
		["unauthorized", true],
		["switched", false],
		["failed", false],
		["skipped", false],
		["toString", false],
	])("treats %s as a refusal: %s", (result, expected) => {
		expect(isOrganizationSwitchRefusal(result)).toBe(expected);
	});
});
