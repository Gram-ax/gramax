import { SidebarProvider as UiKitSidebarProvider } from "ics-ui-kit/components/sidebar";
import { type ComponentProps, forwardRef, useEffect } from "react";

// ics-ui-kit toggles the sidebar on Mod+B from a `window` listener and ignores `defaultPrevented`,
// so the editor's bold shortcut would toggle it too; stop a handled Mod+B before it reaches `window`.
const useStopHandledToggleShortcut = () => {
	useEffect(() => {
		// One listener per provider: a shared function would be removed for all of them by the first unmount.
		const stopHandled = (event: KeyboardEvent) => {
			if (event.defaultPrevented && event.key === "b" && (event.metaKey || event.ctrlKey))
				event.stopPropagation();
		};
		document.addEventListener("keydown", stopHandled);
		return () => document.removeEventListener("keydown", stopHandled);
	}, []);
};

export const SidebarProvider = forwardRef<HTMLDivElement, ComponentProps<typeof UiKitSidebarProvider>>((props, ref) => {
	useStopHandledToggleShortcut();

	return <UiKitSidebarProvider ref={ref} {...props} />;
});
