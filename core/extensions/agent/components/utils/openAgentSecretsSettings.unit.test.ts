import type PageDataContext from "@core/Context/PageDataContext";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import PageDataContextService from "@core-ui/ContextServices/PageDataContext";
import { Level } from "@ext/settings/logic/settings";
import { renderHook } from "@testing-library/react";
import { createElement, type ReactElement } from "react";
import { useOpenAgentSecretsSettings } from "./openAgentSecretsSettings";

jest.mock("@core-ui/ContextServices/ModalToOpenService/ModalToOpenService", () => ({
	// biome-ignore lint/style/useNamingConvention: expected
	__esModule: true,
	default: { setValue: jest.fn(), resetValue: jest.fn() },
}));

const openWith = (enterpriseCloud: { url: string; enabled: boolean }) => {
	const value = { conf: { enterpriseCloud } } as PageDataContext;
	const wrapper = ({ children }: { children: ReactElement }) =>
		createElement(PageDataContextService.Provider, { value, children });
	const { result } = renderHook(() => useOpenAgentSecretsSettings(), { wrapper });
	result.current();
};

describe("useOpenAgentSecretsSettings", () => {
	beforeEach(() => {
		(ModalToOpenService.setValue as jest.Mock).mockClear();
	});

	test("opens the app settings modal on the keys-and-passwords tab", () => {
		openWith({ url: "", enabled: false });

		expect(ModalToOpenService.setValue).toHaveBeenCalledWith(
			ModalToOpen.AppSettings,
			expect.objectContaining({ defaultLevel: Level.app, defaultAppTab: "keys-passwords" }),
		);
	});

	test("opens the cloud settings modal on the same tab when running in the cloud", () => {
		openWith({ url: "https://cloud.example.com", enabled: true });

		expect(ModalToOpenService.setValue).toHaveBeenCalledWith(
			ModalToOpen.GesAppSettings,
			expect.objectContaining({ defaultLevel: Level.app, defaultAppTab: "keys-passwords" }),
		);
	});
});
