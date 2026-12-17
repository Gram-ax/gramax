import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import { PlatformServiceNew } from "@core-ui/PlatformService";
import { openNotificationSettings } from "./subscriptions/openNotificationSettings";

describe("notification authoring platforms", () => {
	afterEach(() => jest.restoreAllMocks());

	test("returning through standalone ancestor dialogs refreshes the caller only on the final close", () => {
		jest.spyOn(PlatformServiceNew, "isWeb", "get").mockReturnValue(true);
		const open = jest
			.spyOn(ModalToOpenService, "addModal")
			.mockReturnValueOnce("section")
			.mockReturnValueOnce("catalog");
		const close = jest.spyOn(ModalToOpenService, "removeModal").mockImplementation(() => undefined);
		const refresh = jest.fn();
		openNotificationSettings("section/_index.md", refresh);
		open.mock.calls[0][1].onNavigateToParent("");
		expect(close).toHaveBeenLastCalledWith("section");
		expect(refresh).not.toHaveBeenCalled();
		open.mock.calls[1][1].onClose();
		expect(close).toHaveBeenLastCalledWith("catalog");
		expect(refresh).toHaveBeenCalledTimes(1);
	});

	test.each(["web", "desktop", "docportal", "static", "cli"])("modal entry points respect %s", (platform) => {
		jest.spyOn(PlatformServiceNew, "isWeb", "get").mockReturnValue(platform === "web");
		jest.spyOn(PlatformServiceNew, "isDesktop", "get").mockReturnValue(platform === "desktop");
		const open = jest.spyOn(ModalToOpenService, "addModal").mockReturnValue("test-modal");
		openNotificationSettings("catalog/article.md");
		expect(open).toHaveBeenCalledTimes(platform === "web" || platform === "desktop" ? 1 : 0);
	});
});
