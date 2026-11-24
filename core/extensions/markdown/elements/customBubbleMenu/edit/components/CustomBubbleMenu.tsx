import {
	type BubbleMenuPluginProps,
	CustomBubbleMenuPlugin,
} from "@ext/markdown/elements/customBubbleMenu/edit/logic/customBubbleMenuPlugin";
import { useCurrentEditor } from "@tiptap/react";
import type React from "react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Optional<T, K extends keyof T> = Pick<Partial<T>, K> & Omit<T, K>;

type TippyOptions = BubbleMenuPluginProps["tippyOptions"];

export type BubbleMenuProps = Omit<
	Optional<BubbleMenuPluginProps, "pluginKey">,
	"element" | "editor" | "tippyOptions"
> & {
	editor: BubbleMenuPluginProps["editor"] | null;
	className?: string;
	attributes?: React.HTMLAttributes<HTMLDivElement>;
	portal?: boolean;
	children: React.ReactNode;
	updateDelay?: number;
	tippyOptions?: TippyOptions | (() => TippyOptions);
};

export const CustomBubbleMenu = (props: BubbleMenuProps) => {
	const [element, setElement] = useState<HTMLDivElement | null>(null);
	// Tippy moves its content element. React owns only its children in portal mode,
	// so moving that host does not break React's event handling or unmounting.
	const [portalHost] = useState(() =>
		props.portal && typeof document !== "undefined" ? document.createElement("div") : null,
	);
	useEffect(() => {
		if (!portalHost) return;
		portalHost.style.visibility = "hidden";
		setElement(portalHost);
		return () => portalHost.remove();
	}, [portalHost]);
	const { editor: currentEditor } = useCurrentEditor();
	const {
		editor: providedEditor,
		pluginKey = "bubbleMenu",
		shouldShow = null,
		tippyOptions,
		updateDelay,
		refreshOn,
	} = props;
	const tippyOptionsRef = useRef(tippyOptions);
	tippyOptionsRef.current = tippyOptions;

	useEffect(() => {
		if (!element) {
			return;
		}

		if (providedEditor?.isDestroyed || currentEditor?.isDestroyed) {
			return;
		}

		const tippyOptions =
			typeof tippyOptionsRef.current === "function" ? tippyOptionsRef.current() : (tippyOptionsRef.current ?? {});

		const menuEditor = providedEditor || currentEditor;

		if (!menuEditor) {
			console.warn(
				"BubbleMenu component is not rendered inside of an editor component or does not have editor prop.",
			);
			return;
		}

		const plugin = CustomBubbleMenuPlugin({
			updateDelay,
			editor: menuEditor,
			element,
			pluginKey,
			shouldShow,
			tippyOptions,
			refreshOn,
		});

		menuEditor.registerPlugin(plugin);
		return () => {
			menuEditor.unregisterPlugin(pluginKey);
		};
	}, [currentEditor, element, pluginKey, providedEditor, shouldShow, updateDelay, refreshOn]);

	const menu = (
		<div
			{...props.attributes}
			className={props.className}
			ref={portalHost ? undefined : setElement}
			style={portalHost ? undefined : { visibility: "hidden" }}
		>
			{props.children}
		</div>
	);
	return portalHost ? createPortal(menu, portalHost) : menu;
};
