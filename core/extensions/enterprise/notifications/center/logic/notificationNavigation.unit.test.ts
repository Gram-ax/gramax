import { PlatformServiceNew } from "@core-ui/PlatformService";
import { openNotificationTarget, registerNotificationTarget } from "./notificationNavigation";

it("keeps the group and branch of a catalog invitation in the editor", async () => {
	const platform = jest.spyOn(PlatformServiceNew, "isDocPortal", "get").mockReturnValue(false);
	try {
		const target = { kind: "catalog", href: "/org%2Fteam/A/release%2Fdocs/-/" };
		const navigate = jest.fn();
		await openNotificationTarget(target, new AbortController().signal, navigate);
		expect(navigate).toHaveBeenCalledWith(target.href);
	} finally {
		platform.mockRestore();
	}
});

it("opens the shared catalog in the portal", async () => {
	const platform = jest.spyOn(PlatformServiceNew, "isDocPortal", "get").mockReturnValue(true);
	try {
		const navigate = jest.fn();
		await openNotificationTarget(
			{ kind: "catalog", href: "/team/A/main/-/" },
			new AbortController().signal,
			navigate,
		);
		expect(navigate).toHaveBeenCalledWith("/A");
	} finally {
		platform.mockRestore();
	}
});

it("routes a target to its owner and cancels delayed focus when the panel closes", async () => {
	const navigate = jest.fn(),
		focus = jest.fn();
	let loaded: () => void;
	const ready = new Promise<void>((resolve) => {
		loaded = resolve;
	});
	const stop = registerNotificationTarget("discussion", async ({ params }, signal) => {
		await ready;
		if (!signal.aborted) focus(params?.reply);
	});
	try {
		const controller = new AbortController();
		const target = { kind: "discussion", href: "/articles/1#reply-84", params: { reply: "84" } };
		const pending = openNotificationTarget(target, controller.signal, navigate);
		controller.abort();
		loaded();
		await expect(pending).resolves.toBe(false);
		expect(focus).not.toHaveBeenCalled();
		await expect(openNotificationTarget(target, new AbortController().signal, navigate)).resolves.toBe("handled");
		expect(focus).toHaveBeenCalledWith("84");
		expect(navigate).not.toHaveBeenCalled();
	} finally {
		stop();
	}
});
it("opens the compatible application link for an unknown target", async () => {
	const navigate = jest.fn();
	const signal = new AbortController().signal;
	expect(await openNotificationTarget({ kind: "future", href: "/tasks/4" }, signal, navigate)).toBe("navigated");
	expect(await openNotificationTarget({ kind: "future", href: "//untrusted.example" }, signal, navigate)).toBe(false);
	expect(navigate.mock.calls).toEqual([["/tasks/4"]]);
});
