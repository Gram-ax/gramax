import { loadResourceAccess } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessLoader";
import { saveResourceAccess } from "@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave";
import { GroupSource } from "@ext/enterprise/components/admin/settings/workspace/components/access/components/group/types/GroupTypes";
import { act, renderHook, waitFor } from "@testing-library/react";
import { toast } from "@ui-kit/Toast";
import { useResourceAccess } from "./useResourceAccess";

const mockCatalogResource = {
	email: "owner@example.com",
	gesUrl: "https://ges.example",
	isCloud: false,
	page: { conf: { enterpriseCloud: { url: "" } } },
	resourceId: "group/catalog",
	token: "token",
};
jest.mock("./useCatalogResource", () => ({ useCatalogResource: () => mockCatalogResource }));
jest.mock("@ui-kit/Toast", () => ({ toast: jest.fn() }));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessLoader", () => ({
	loadResourceAccess: jest.fn(),
}));
jest.mock("@components/Layouts/CatalogLayout/RightNavigation/SharePopover/model/shareAccessSave", () => ({
	saveResourceAccess: jest.fn(),
}));

const load = jest.mocked(loadResourceAccess);
const popoverDataRequested = () => load.mock.calls.map(([args]) => args.withPopoverData);

const renderAccess = (isOpen: boolean) =>
	renderHook(
		({ isOpen }) =>
			useResourceAccess({
				canManageEnterpriseEditors: false,
				canLoadEnterpriseAccessSettings: true,
				enabled: true,
				isOpen,
			}),
		{ initialProps: { isOpen } },
	);

beforeEach(() => {
	load.mockReset();
	load.mockResolvedValue({
		editorSeats: null,
		error: false,
		membersError: false,
		members: [],
		groups: {},
		resource: null,
	});
});

describe("Loading the catalog access for the share button", () => {
	it("asks GES for the access alone while the popover is closed, and not again on window focus", async () => {
		renderAccess(false);
		await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
		act(() => {
			window.dispatchEvent(new Event("focus"));
		});
		expect(popoverDataRequested()).toEqual([false]);
	});

	it("loads the groups when the popover opens and refreshes on focus only while it is open", async () => {
		const { rerender } = renderAccess(false);
		await waitFor(() => expect(load).toHaveBeenCalledTimes(1));

		rerender({ isOpen: true });
		await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
		act(() => {
			window.dispatchEvent(new Event("focus"));
		});
		await waitFor(() => expect(load).toHaveBeenCalledTimes(3));

		rerender({ isOpen: false });
		act(() => {
			window.dispatchEvent(new Event("focus"));
		});
		expect(popoverDataRequested()).toEqual([false, true, true]);
	});
});

describe("Access management in a Cloud organization", () => {
	const resource = {
		id: "group/catalog",
		mainBranch: "",
		mainBranchProtected: false,
		access: { users: [], groups: [] },
	};

	beforeEach(() => {
		mockCatalogResource.isCloud = true;
	});
	afterEach(() => {
		mockCatalogResource.isCloud = false;
	});

	it("belongs to whoever Cloud gave the access to, before the members are loaded", async () => {
		load.mockResolvedValue({
			editorSeats: null,
			error: false,
			membersError: false,
			members: [],
			groups: {},
			resource,
		});

		const { result } = renderAccess(false);

		await waitFor(() => expect(result.current.canManageCloudEditors).toBe(true));
	});

	it("is not given when Cloud refuses the access", async () => {
		load.mockRejectedValue(new Error("not found"));

		const { result } = renderAccess(false);

		await waitFor(() => expect(result.current.error).toBe(true));
		expect(result.current.canManageCloudEditors).toBe(false);
	});

	it("marks members as pending only on the first popover open for the catalog", async () => {
		let resolvePopoverLoad: (value: Awaited<ReturnType<typeof loadResourceAccess>>) => void = () => undefined;
		load.mockResolvedValueOnce({
			editorSeats: null,
			error: false,
			membersError: false,
			members: [],
			groups: {},
			resource,
		}).mockImplementationOnce(
			() =>
				new Promise((resolve) => {
					resolvePopoverLoad = resolve;
				}),
		);

		const { result, rerender } = renderAccess(false);
		await waitFor(() => expect(load).toHaveBeenCalledTimes(1));
		expect(result.current.isMembersPending).toBe(false);

		rerender({ isOpen: true });
		expect(result.current.isMembersPending).toBe(true);

		await act(async () => {
			resolvePopoverLoad({
				editorSeats: null,
				error: false,
				membersError: false,
				members: [
					{ email: "owner@example.com", name: "Owner", type: "user", isOwner: true, aiAgentAccess: false },
				],
				groups: {},
				resource,
			});
		});
		await waitFor(() => expect(result.current.isMembersPending).toBe(false));

		// Window focus refresh does not flash skeletons again.
		load.mockImplementationOnce(() => new Promise(() => undefined));
		act(() => {
			window.dispatchEvent(new Event("focus"));
		});
		expect(result.current.isMembersPending).toBe(false);
	});
});

describe("Saving the catalog access from the popover", () => {
	it.each([
		["empty", "Access changes saved. There is nobody to notify."],
		["failed", "Access was saved. The invitation notification could not be sent."],
		["partial", "Access changes saved. Some recipients could not be notified."],
	] as const)("keeps granted access and reports %s notification delivery", async (status, message) => {
		const resource = {
			id: "group/catalog",
			mainBranch: "main",
			mainBranchProtected: false,
			access: { users: [], groups: [] },
		};
		load.mockResolvedValue({
			editorSeats: null,
			error: false,
			membersError: false,
			members: [],
			groups: {},
			resource,
		});
		const save = jest.mocked(saveResourceAccess);
		save.mockClear();
		save.mockResolvedValueOnce({ shareNotification: status });
		const { result } = renderAccess(true);
		await waitFor(() => expect(result.current.resource).toEqual(resource));

		const access = { users: [{ value: "reader@example.com", role: "reader" as const }], groups: [] };
		const shareNotification = {
			eventId: "eec77ebb-e22d-4d33-9887-e32876472eb0",
		};
		load.mockResolvedValue({
			editorSeats: null,
			error: false,
			membersError: false,
			members: [],
			groups: {},
			resource: { ...resource, access },
		});
		await act(() => result.current.saveAccess(access, [], [], shareNotification, true));

		expect(result.current.resource.access).toEqual(access);
		expect(save).toHaveBeenCalledTimes(1);
		expect(save.mock.calls[0][0].shareNotification).toEqual(shareNotification);
		expect(toast).toHaveBeenCalledWith(message, {
			status: status === "empty" ? "info" : "warning",
		});
	});

	it("uses the latest catalog settings for further edits even when the invitation is retried by the transport", async () => {
		const resource = {
			id: "group/catalog",
			mainBranch: "master",
			mainBranchProtected: false,
			access: { users: [], groups: [] },
		};
		const data = { resource, editorSeats: null, error: false, membersError: false, members: [], groups: {} };
		load.mockResolvedValue(data);
		const { result } = renderAccess(true);
		await waitFor(() => expect(result.current.resource).toEqual(resource));
		load.mockResolvedValue({ ...data, resource: { ...resource, mainBranch: "release" } });
		const save = jest.mocked(saveResourceAccess);
		save.mockReset().mockResolvedValue(undefined);
		await act(() =>
			result.current.saveAccess(
				resource.access,
				[],
				[],
				{
					eventId: "eec77ebb-e22d-4d33-9887-e32876472eb0",
				},
				true,
			),
		);
		expect(toast).toHaveBeenCalledWith("Invitation sent.", { status: "success" });
		await act(() => result.current.saveAccess(resource.access));
		expect(save.mock.calls[1][0].resource.mainBranch).toBe("release");
	});

	it("keeps the main branch, its protection and the reviewers' branches, which the popover does not show", async () => {
		const resource = {
			id: "group/catalog",
			mainBranch: "master",
			mainBranchProtected: true,
			access: {
				users: [{ value: "reviewer@example.com", role: "reviewer" as const, props: { branches: ["review"] } }],
				groups: [],
			},
		};
		load.mockResolvedValue({
			editorSeats: null,
			error: false,
			membersError: false,
			members: [],
			groups: {},
			resource,
		});
		const save = jest.mocked(saveResourceAccess);
		save.mockClear();
		save.mockResolvedValue(undefined);
		const { result } = renderAccess(true);
		await waitFor(() => expect(result.current.resource).toEqual(resource));

		const access = {
			...resource.access,
			groups: [{ id: "team", role: "reader" as const, source: GroupSource.GX_GROUPS }],
		};
		await act(() => result.current.saveAccess(access));

		expect(save).toHaveBeenCalledTimes(1);
		expect(save.mock.calls[0][0].resource).toEqual({
			id: "group/catalog",
			mainBranch: "master",
			mainBranchProtected: true,
			access,
		});
	});

	it("does not show the empty-recipients toast for row role edits or revocations without draft invitations", async () => {
		const resource = {
			id: "group/catalog",
			mainBranch: "main",
			mainBranchProtected: false,
			access: { users: [{ value: "reader@example.com", role: "reader" as const }], groups: [] },
		};
		load.mockResolvedValue({
			editorSeats: null,
			error: false,
			membersError: false,
			members: [],
			groups: {},
			resource,
		});
		const save = jest.mocked(saveResourceAccess);
		save.mockClear();
		jest.mocked(toast).mockClear();
		save.mockResolvedValueOnce({ shareNotification: "empty" });
		const { result } = renderAccess(true);
		await waitFor(() => expect(result.current.resource).toEqual(resource));

		await act(() =>
			result.current.saveAccess({ users: [], groups: [] }, undefined, undefined, {
				eventId: "eec77ebb-e22d-4d33-9887-e32876472eb0",
			}),
		);

		expect(toast).not.toHaveBeenCalled();
	});
});
