import { GroupTypeBadge } from "@ext/enterprise/components/admin/settings/components/GroupTypeBadge";
import type { RoleValue } from "@ext/enterprise/components/admin/settings/members/model/roleRules";
import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import t from "@ext/localization/locale/translate";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { TooltipProvider } from "@ui-kit/Tooltip";

const hoverHint = (role: RoleValue) => {
	render(
		<TooltipProvider>
			<GroupTypeBadge group={{ id: "sso-dev", source: GroupSource.SSO_GROUPS }} role={role} />
		</TooltipProvider>,
	);
	fireEvent.pointerMove(screen.getByText(t("enterprise.admin.groups.badges.sso")));
	act(() => jest.runAllTimers());
	return screen.queryByRole("tooltip")?.textContent;
};

describe("GroupTypeBadge", () => {
	// jsdom has no PointerEvent, and a tooltip opens on pointermove.
	const hadPointerEvent = "PointerEvent" in window;
	beforeAll(() => {
		if (!hadPointerEvent) window.PointerEvent = class extends MouseEvent {} as typeof PointerEvent;
		jest.useFakeTimers();
	});
	afterAll(() => {
		if (!hadPointerEvent) delete (window as { PointerEvent?: typeof PointerEvent }).PointerEvent;
		jest.useRealTimers();
	});

	test("warns about the license on an SSO group whose role is above reader", () => {
		expect(hoverHint("editor")).toBe(t("enterprise.admin.groups.sso-licensed-only-hint"));
	});

	test("counts a mixed role as above reader", () => {
		expect(hoverHint("__mixed__")).toBe(t("enterprise.admin.groups.sso-licensed-only-hint"));
	});

	test("says nothing about the license on an SSO group with the reader role", () => {
		expect(hoverHint("reader")).toBeUndefined();
	});
});
