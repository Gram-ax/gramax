import { NodeViewContent, type NodeViewProps, NodeViewWrapper } from "@tiptap/react";
import { Input } from "@ui-kit/Input";
import { type ChangeEvent, useCallback, useRef, useState } from "react";
import BlockWrapper from "./BlockWrapper";

const BlockContentFieldComponent = ({ node, extension, updateAttributes }: NodeViewProps) => {
	const [isEditable] = useState(extension.options.editable);
	const hoverElementRef = useRef<HTMLDivElement>(null);
	const placeholder = node.attrs.placeholder;

	const updatePlaceholder = useCallback(
		(text: string) => {
			updateAttributes({ placeholder: text });
		},
		[updateAttributes],
	);

	const onChange = useCallback(
		(event: ChangeEvent<HTMLInputElement>) => {
			const value = event.target.value;
			updatePlaceholder(value);
		},
		[updatePlaceholder],
	);

	return (
		<NodeViewWrapper ref={hoverElementRef}>
			<BlockWrapper readOnly={!isEditable}>
				{isEditable ? (
					<NodeViewContent />
				) : (
					<Input onChange={onChange} type="text" value={placeholder} variant="plain" />
				)}
			</BlockWrapper>
		</NodeViewWrapper>
	);
};

export default BlockContentFieldComponent;
