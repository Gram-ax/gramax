import type { MemberAggregate } from "@ext/enterprise/components/admin/settings/members/model/Member";
import { act, renderHook } from "@testing-library/react";
import { type MemberRoles, useMemberAccessForm } from "./useMemberAccessForm";

jest.mock("@ext/enterprise/components/admin/contexts/SettingsContext", () => ({
	useSettings: () => ({ getUserRules: () => [] }),
}));
jest.mock("@ext/enterprise/components/admin/settings/members/hooks/useEditorSlotStatus", () => ({
	useEditorSlotStatus: () => ({ editorSlotsFull: false, effectiveEditorsUsed: 0 }),
}));
jest.mock("@ext/enterprise/components/admin/settings/members/hooks/useMemberAccessTable", () => ({
	useMemberAccessTable: () => ({ originalAccesses: [], accessRows: [], accessPickerState: {} }),
}));
jest.mock("@ext/enterprise/components/admin/settings/members/hooks/useEditorRevoke", () => ({
	useEditorRevoke: ({ setIsEditor }: { setIsEditor: (value: boolean) => void }) => ({ setIsEditor, dialog: null }),
}));

const aggregate = { editorLimit: { count: 0 } } as MemberAggregate;
const roles = (overrides: Partial<MemberRoles> = {}): MemberRoles => ({
	isEditor: false,
	isAdmin: false,
	aiAgentAccess: false,
	...overrides,
});

const renderForm = () =>
	renderHook(
		({ initialRoles }) => useMemberAccessForm({ email: "a@example.com", aggregate, initialRoles, isOwner: false }),
		{
			initialProps: { initialRoles: roles() },
		},
	);

describe("Member access form while the access data reloads", () => {
	test("keeps a switched role when the same roles arrive again", () => {
		const { result, rerender } = renderForm();
		act(() => result.current.data.setAiAgentAccess(true));

		rerender({ initialRoles: roles() });

		expect(result.current.data.aiAgentAccess).toBe(true);
	});

	test("takes the late editor role and keeps the AI access edit", () => {
		const { result, rerender } = renderForm();
		act(() => result.current.data.setAiAgentAccess(true));

		rerender({ initialRoles: roles({ isEditor: true }) });

		expect(result.current.data.isEditor).toBe(true);
		expect(result.current.data.aiAgentAccess).toBe(true);
	});
});
