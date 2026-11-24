import { classNames } from "@components/libs/classNames";
import useWatch from "@core-ui/hooks/useWatch";
// biome-ignore lint/style/noRestrictedImports: the caption styles stay in styled() until the component moves to Tailwind
import styled from "@emotion/styled";
import t from "@ext/localization/locale/translate";
import { applyTypography } from "@ext/markdown/elements/typography/typography";
import { isEmbeddedEditor } from "@ext/markdown/elementsUtils/editorContext/EditorContext";
import type { Editor } from "@tiptap/core";
import {
	type ChangeEvent,
	type FocusEvent,
	forwardRef,
	type KeyboardEvent,
	type RefObject,
	useEffect,
	useRef,
} from "react";

interface CaptionProps {
	text: string;
	autoFocus?: boolean;
	editor: Editor;
	getPos: () => number;
	onUpdate: (text: string) => void;
	onLoseFocus: (e: FocusEvent) => void;
	className?: string;
	visible?: boolean;
}

const supportsFieldSizing = () => typeof CSS !== "undefined" && CSS.supports("field-sizing", "content");

const fitHeightToText = (textarea: HTMLTextAreaElement) => {
	if (supportsFieldSizing() || !textarea.isConnected) return;
	textarea.style.height = "auto";
	textarea.style.height = `${textarea.scrollHeight}px`;
};

// Without field-sizing the height is set by hand, so it must follow the width and the moment the node view is attached.
const useFitHeightFallback = (ref: RefObject<HTMLTextAreaElement>) => {
	useEffect(() => {
		const textarea = ref.current;
		if (!textarea || supportsFieldSizing()) return;

		let rafId: number | null = null;
		const observer = new ResizeObserver(() => {
			if (rafId !== null) return;
			rafId = requestAnimationFrame(() => {
				rafId = null;
				fitHeightToText(textarea);
			});
		});
		observer.observe(textarea);

		return () => {
			observer.disconnect();
			if (rafId !== null) cancelAnimationFrame(rafId);
		};
	}, [ref]);
};

const Caption = forwardRef<HTMLTextAreaElement, CaptionProps>((props, ref: RefObject<HTMLTextAreaElement>) => {
	const { text, editor, getPos, onUpdate, onLoseFocus, className, visible = false } = props;

	const caretBeforeArrowDown = useRef<number | null>(null);
	const isLocked = !editor.isEditable && isEmbeddedEditor(editor);

	const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter") e.preventDefault();
		if (e.key === "ArrowDown") caretBeforeArrowDown.current = e.currentTarget.selectionEnd;
	};

	const onKeyUp = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter") return editor.commands.focus(getPos(), { scrollIntoView: false });
		if (e.key === "ArrowDown") {
			// A wrapped caption moves the caret down a line first; leave only once it cannot move.
			const caretMoved = e.currentTarget.selectionEnd !== caretBeforeArrowDown.current;
			caretBeforeArrowDown.current = null;
			if (!caretMoved) {
				return editor.commands.focus(getPos(), { scrollIntoView: false });
			}
		}
	};

	const preventSelect = (e: FocusEvent<HTMLTextAreaElement>) => {
		e.target.classList.remove("no-selection");
	};

	const preOnBlur = (e: FocusEvent<HTMLTextAreaElement>) => {
		e.target.classList.add("no-selection");
		if (visible && !isLocked) onLoseFocus(e);
	};

	useWatch(() => {
		const input = ref.current;
		if (!input) return;

		input.value = text;
		fitHeightToText(input);
	}, [text]);

	useFitHeightFallback(ref);

	const onChange = (e: ChangeEvent<HTMLTextAreaElement>) => {
		if (isLocked) return;
		if ((e.nativeEvent as InputEvent).inputType === "insertText") applyTypographyAtCaret(e.target);
		const value = e.target.value;
		const singleLine = value.replace(/\r?\n/g, " ");
		if (singleLine !== value) {
			const caret = value.slice(0, e.target.selectionEnd).replace(/\r?\n/g, " ").length;
			e.target.value = singleLine;
			e.target.setSelectionRange(caret, caret);
		}
		fitHeightToText(e.target);
		onUpdate(singleLine);
	};

	return (
		<textarea
			className={classNames(className, { visible }, ["no-selection", "resource-caption"])}
			defaultValue={text}
			onBlur={preOnBlur}
			onChange={onChange}
			onFocus={preventSelect}
			onKeyDown={onKeyDown}
			onKeyUp={onKeyUp}
			placeholder={t("signature")}
			readOnly={isLocked}
			ref={ref}
			rows={1}
		/>
	);
});

const applyTypographyAtCaret = (input: HTMLTextAreaElement) => {
	const caret = input.selectionStart;
	if (caret === null || caret !== input.selectionEnd) return;

	const replaced = applyTypography(input.value.slice(0, caret));
	if (replaced === null) return;

	input.value = replaced + input.value.slice(caret);
	input.setSelectionRange(replaced.length, replaced.length);
};

export default styled(Caption)`
	display: flex;
	width: 100%;
	font-size: 0.875em;
	font-weight: 300;
	line-height: 1.4em;
	text-align: center;
	max-height: 0;
	resize: none;
	overflow: hidden;
	overflow-wrap: anywhere;
	outline: none;
	border: none;
	color: var(--color-image-title);
	font-style: italic;
	background-color: transparent;
	transition: max-height var(--transition-time-fast) ease-in-out;

	&:focus {
		outline: none;
		border: none;
		user-select: none;
	}

	&.no-selection::selection {
		background-color: transparent !important;
	}

	&.visible {
		max-height: none;
		field-sizing: content;
		padding: 1px 2px;
		margin-top: -4px;
	}
`;
