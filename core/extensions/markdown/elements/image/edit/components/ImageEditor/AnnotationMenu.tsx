import Tooltip from "@components/Atoms/Tooltip";
import ButtonsLayout from "@components/Layouts/ButtonLayout";
import ModalLayoutDark from "@components/Layouts/ModalLayoutDark";
import debounceFunction from "@core-ui/debounceFunction";
import t from "@ext/localization/locale/translate";
import Button from "@ext/markdown/core/edit/components/Menu/Button";
import { Input } from "@ui-kit/Input";
import { type FormEventHandler, useEffect, useRef, useState } from "react";
import type { DirectionType } from "../../model/imageEditorTypes";

const ANNOTATION_MENU_SYMBOL = Symbol();

interface AnnotationMenuProps {
	index: number;
	tooltipText: string;
	setTooltipText: (index: number, text: string) => void;
	setIndex: (index: number, newIndex: number) => void;
	curDirection: DirectionType;
	changeDirection: (index: number, direction: DirectionType) => void;
	remove: (index: number, bSave: boolean) => void;
	maxIndex: number;
}

const directionIcons = {
	["top-left"]: "arrow-up-left",
	["top-right"]: "arrow-up-right",
	["bottom-right"]: "arrow-down-right",
	["bottom-left"]: "arrow-down-left",
};

const getNewDirection = (curDirection: DirectionType): DirectionType => {
	if (curDirection === "top-left") return "top-right";
	if (curDirection === "top-right") return "bottom-right";
	if (curDirection === "bottom-right") return "bottom-left";
	return "top-left";
};

const AnnotationMenu = (props: AnnotationMenuProps) => {
	const { index, maxIndex, curDirection, setIndex, tooltipText, setTooltipText, changeDirection, remove } = props;

	const [text, setText] = useState<string>(tooltipText);
	const [cIndex, setCIndex] = useState<number>(index);
	const [indexErrorText, setIndexErrorText] = useState<string>(null);

	const textRef = useRef<HTMLInputElement>();
	const indexRef = useRef<HTMLInputElement>();

	const localizedDelete = t("delete");
	const invalidIndex = t("invalid-index");
	const annotationText = t("annotation-text");

	const localizeDirections = {
		["bottom-left"]: t("bottom-left-pointer"),
		["bottom-right"]: t("bottom-right-pointer"),
		["top-left"]: t("top-left-pointer"),
		["top-right"]: t("top-right-pointer"),
	};

	useEffect(() => {
		setText(tooltipText);
	}, [tooltipText]);

	useEffect(() => {
		const indexInput = indexRef.current;
		if (!indexInput) return;
		setCIndex(index + 1);
		indexInput.value = "";
	}, [index]);

	const validateIndex: FormEventHandler<HTMLInputElement> = (event) => {
		const inputElement = event.target as HTMLInputElement;
		const value = +inputElement.value;
		if (value === null || value === undefined || value === 0) return;
		if (value < 1 || value > maxIndex) {
			setIndexErrorText(invalidIndex);
			return;
		}

		setIndexErrorText(null);
	};

	return (
		<div id={`toolbar/${index}`} style={{ position: "relative" }}>
			<ModalLayoutDark>
				<ButtonsLayout>
					<Input
						onChange={(event) => {
							const text = event.target.value.replace(",", "");
							setText(text);
							debounceFunction(ANNOTATION_MENU_SYMBOL, () => setTooltipText(index, text), 200);
						}}
						placeholder={annotationText}
						ref={textRef}
						style={{ width: "15rem" }}
						type="text"
						value={text}
						variant="plain"
					/>

					{maxIndex > 1 && (
						<>
							<div className="divider" />

							<Tooltip content={<span>{indexErrorText}</span>} visible={Boolean(indexErrorText)}>
								<Input
									disabled={maxIndex === 1}
									max={maxIndex}
									min={1}
									onChange={(event) => setIndex(index, +event.target.value)}
									onInput={validateIndex}
									placeholder={`#${cIndex}`}
									ref={indexRef}
									style={{ width: "2rem" }}
									type="number"
									value=""
									variant="plain"
								/>
							</Tooltip>
						</>
					)}

					<div className="divider" />

					<Button
						icon={directionIcons[curDirection]}
						onClick={() => changeDirection(index, getNewDirection(curDirection))}
						tooltipText={localizeDirections[curDirection]}
					/>
					<div className="divider" />
					<Button icon={"trash"} onClick={() => remove(index, true)} tooltipText={localizedDelete} />
				</ButtonsLayout>
			</ModalLayoutDark>
		</div>
	);
};

export default AnnotationMenu;
