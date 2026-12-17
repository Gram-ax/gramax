import FetchService from "@core-ui/ApiServices/FetchService";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import type { OrganizationListItem } from "@ext/enterprise-cloud/GesCloudApi";
import initEnterpriseCloud from "@ext/enterprise-cloud/utils/initEnterpriseCloud";
import { act, renderHook } from "@testing-library/react";
import useSwitchOrganization from "./useSwitchOrganization";

jest.mock("@core-ui/ApiServices/FetchService", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: { fetch: jest.fn() },
}));
jest.mock("@ext/enterprise-cloud/utils/initEnterpriseCloud", () => ({
	// biome-ignore lint/style/useNamingConvention: Jest ESM mock marker
	__esModule: true,
	default: jest.fn(),
}));
jest.mock("@core-ui/stores/ApiUrlCreatorStore/ApiUrlCreatorStore.provider", () => {
	const creator = { switchGesCloudOrganization: (url: string, id: string) => `${url}#${id}` };
	const getCreator = () => creator;
	return { useApiUrlCreator: getCreator, useGetApiUrlCreator: () => getCreator };
});
jest.mock("@core-ui/hooks/usePlatform", () => ({ usePlatform: () => ({ environment: "tauri" }) }));
jest.mock("@core/Api/useRouter", () => ({ useRouter: () => ({}) }));

const fetchMock = FetchService.fetch as jest.Mock;
const initMock = initEnterpriseCloud as jest.Mock;

const organization = {
	type: "organization",
	organizationInfo: { id: "w2ncq", redirectUrl: "https://w2ncq.gram.ax/", name: "chk", current: false },
} as unknown as OrganizationListItem;

const response = (ok: boolean, result?: string) => ({ ok, json: async () => result });
const switched = response(true, "switched");

const deferred = () => {
	let resolve: () => void = () => {};
	const promise = new Promise<void>((r) => {
		resolve = r;
	});
	return { promise, resolve };
};

describe("useSwitchOrganization", () => {
	beforeEach(() => {
		fetchMock.mockReset();
		initMock.mockReset();
	});

	test("a second pick while the workspace of the first is still being added starts no second switch", async () => {
		const init = deferred();
		fetchMock.mockResolvedValue(switched);
		initMock.mockReturnValue(init.promise);
		const { result } = renderHook(() => useSwitchOrganization());

		let first: Promise<unknown>;
		await act(async () => {
			first = result.current.switchOrganization(organization);
		});
		expect(result.current.isSwitching).toBe(true);

		await act(() => result.current.switchOrganization(organization));
		expect(fetchMock).toHaveBeenCalledTimes(1);

		await act(async () => {
			init.resolve();
			await first;
		});
		expect(result.current.isSwitching).toBe(false);
	});

	test("a pick after the switch has finished switches again", async () => {
		fetchMock.mockResolvedValue(switched);
		initMock.mockResolvedValue(undefined);
		const { result } = renderHook(() => useSwitchOrganization());

		await act(() => result.current.switchOrganization(organization));
		await act(() => result.current.switchOrganization(organization));

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(initMock).toHaveBeenCalledTimes(2);
	});

	test("a failed switch releases the guard", async () => {
		fetchMock.mockRejectedValueOnce(new Error("offline")).mockResolvedValue(switched);
		initMock.mockResolvedValue(undefined);
		const { result } = renderHook(() => useSwitchOrganization());

		await act(() => result.current.switchOrganization(organization).catch(() => undefined));
		await act(() => result.current.switchOrganization(organization));

		expect(fetchMock).toHaveBeenCalledTimes(2);
		expect(result.current.isSwitching).toBe(false);
	});

	test.each(["forbidden", "unauthorized"])("a %s handoff keeps the current organization", async (reason) => {
		fetchMock.mockResolvedValue(response(true, reason));
		const setModalSpy = jest.spyOn(ModalToOpenService, "setValue").mockImplementation(() => {});
		const onSwitched = jest.fn();
		const { result } = renderHook(() => useSwitchOrganization());

		let outcome: unknown;
		await act(async () => {
			outcome = await result.current.switchOrganization(organization, onSwitched);
		});

		expect(outcome).toBe(reason);
		expect(onSwitched).not.toHaveBeenCalled();
		expect(initMock).not.toHaveBeenCalled();
		expect(setModalSpy).not.toHaveBeenCalled();
		setModalSpy.mockRestore();
	});

	test("opens refusal modal on handoff refusal when showRefusalModal is enabled", async () => {
		fetchMock.mockResolvedValue(response(true, "forbidden"));
		const setModalSpy = jest.spyOn(ModalToOpenService, "setValue").mockImplementation(() => {});
		const { result } = renderHook(() => useSwitchOrganization({ showRefusalModal: true }));

		let outcome: unknown;
		await act(async () => {
			outcome = await result.current.switchOrganization(organization);
		});

		expect(outcome).toBe("forbidden");
		expect(setModalSpy).toHaveBeenCalledWith(
			ModalToOpen.GesCloudOrganizationSwitchRefusal,
			expect.objectContaining({ reason: "forbidden", onClose: expect.any(Function) }),
		);
		setModalSpy.mockRestore();
	});

	test("a failed command does not re-add the current organization", async () => {
		fetchMock.mockResolvedValue(response(false));
		const { result } = renderHook(() => useSwitchOrganization());

		let outcome: unknown;
		await act(async () => {
			outcome = await result.current.switchOrganization(organization);
		});

		expect(outcome).toBe("failed");
		expect(initMock).not.toHaveBeenCalled();
	});

	test("a switch reports itself before the new workspace is added", async () => {
		fetchMock.mockResolvedValue(switched);
		const order: string[] = [];
		initMock.mockImplementation(async () => order.push("init"));
		const { result } = renderHook(() => useSwitchOrganization());

		await act(() => result.current.switchOrganization(organization, () => order.push("switched")));

		expect(order).toEqual(["switched", "init"]);
	});
});
