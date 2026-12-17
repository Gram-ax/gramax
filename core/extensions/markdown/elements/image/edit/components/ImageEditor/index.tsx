import ButtonsLayout from "@components/Layouts/ButtonLayout";
import ModalLayoutDark from "@components/Layouts/ModalLayoutDark";
import type UnsavedChangesModal from "@components/UnsavedChangesModal";
import ModalToOpenService from "@core-ui/ContextServices/ModalToOpenService/ModalToOpenService";
import ModalToOpen from "@core-ui/ContextServices/ModalToOpenService/model/ModalsToOpen";
import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import Button from "@ext/markdown/core/edit/components/Menu/Button";
import AnnotationMenu from "@ext/markdown/elements/image/edit/components/ImageEditor/AnnotationMenu";
import {
	calculateScale,
	cropImage,
	MINIMUM_SQUARE_SIZE,
	restoreImage,
} from "@ext/markdown/elements/image/edit/logic/imageEditorMethods";
import ObjectRenderer from "@ext/markdown/elements/image/render/components/ObjectRenderer";
import { Icon } from "@ui-kit/Icon";
import {
	type ComponentProps,
	type CSSProperties,
	type MouseEventHandler,
	type ReactEventHandler,
	useEffect,
	useRef,
	useState,
} from "react";
import {
	type AdditionData,
	type AnnotationObject,
	type Crop,
	type DirectionType,
	type EditorProps,
	type ImageObject,
	ImageObjectTypes,
	type ImageProps,
	type SquareObject,
} from "../../model/imageEditorTypes";
import ImageCropper from "./ImageCropper";

const ImageEditor = (props: EditorProps & { className?: string; style?: CSSProperties }) => {
	const { crop, src, objects, handleSave, handleToggle, className, style } = props;
	const [cropEnabled, setCropEnabled] = useState<boolean>(false);
	const [selectedIndex, setSelectedIndex] = useState<number>(null);
	const [elements, setElements] = useState<ImageObject[]>(objects ?? []);
	const [prevElements, setPrevElements] = useState<ImageObject[]>(null);
	const [imageSize, setImageSize] = useState<{ w: number; h: number }>({ w: null, h: null });
	const [curCrop, setCrop] = useState(crop);
	const [prevCrop, setPrevCrop] = useState(null);
	const [additions, setAdditions] = useState<AdditionData[]>([]);
	const [showWarning, setShowWarning] = useState<boolean>(false);
	const [isLoaded, setIsLoaded] = useState<boolean>(false);

	const [tooltipText, setTooltipText] = useState<string>(null);
	const [curDirection, setCurDirection] = useState<DirectionType>(null);

	const [lastKeypress, setLastKeypress] = useState<string>(null);

	const containerRef = useRef<HTMLDivElement>(null);
	const imgRef = useRef<HTMLImageElement>(null);
	const imageContainerRef = useRef<HTMLDivElement>(null);

	const messages = {
		addAnnotation: t("add-annotation"),
		addSquare: t("add-square"),
		cropImage: t("crop-image"),
		cancelCrop: t("cancel-crop"),
		cancel: t("cancel"),
		saveChanges: t("save-changes"),
		dontSave: t("dont-save"),
		unsavedChanges: t("unsaved-changes"),
		exitEditMode: t("exit-edit-mode"),
		apply: t("apply"),
		saveAndExit: t("save-and-exit"),
	};

	const addElement = (newElement: ImageObject) => {
		setSelectedIndex(() => {
			const updatedElements = [...elements, newElement];
			setElements(updatedElements);

			setTooltipText(newElement.text);
			setCurDirection(newElement.direction);

			const newIndex = Math.max(0, updatedElements.length - 1);
			changeData(newIndex, "object", null);
			return newIndex;
		});
	};

	const selectElement = (id: number) => {
		setSelectedIndex(() => {
			const data = elements[id];
			if (data) {
				setTooltipText(data.text);
				setCurDirection(data.direction);
			}

			return id;
		});
	};

	const saveData = (exit: boolean) => {
		const newElements = elements.map((element: ImageObject) => {
			const newElement = {
				...element,
				x: parseFloat(element.x.toFixed(4)),
				y: parseFloat(element.y.toFixed(4)),
			} as unknown as SquareObject;

			if (element.type === ImageObjectTypes.Square) {
				newElement.w = parseFloat(newElement.w.toFixed(4));
				newElement.h = parseFloat(newElement.h.toFixed(4));
			}

			return newElement as ImageObject;
		});

		handleSave(newElements, curCrop);
		setAdditions([]);

		if (exit) handleToggle();
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: pre-existing dependency list; this change only swaps the close icon
	useEffect(() => {
		if (!imgRef.current) return;

		setElements(objects ?? []);
		restoreImage(imgRef.current, imageSize);
	}, [src, objects]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: pre-existing dependency list; this change only swaps the close icon
	useEffect(() => {
		if (!prevCrop) return;
		toggleAnimate();
	}, [prevCrop]);

	const getClickPos = (element: HTMLDivElement, x: number, y: number) => {
		const { left, top, width, height } = element.getBoundingClientRect();
		return { x: Math.round(((x - left) / width) * 100), y: Math.round(((y - top) / height) * 100) };
	};

	let mouseFirstDownPos = { x: 0, y: 0 };
	let squareElement: HTMLDivElement = null;
	let isDrawing = false;

	const handleMouseDown: MouseEventHandler<HTMLDivElement> = (event) => {
		if (event.detail !== 2 || event.target !== imageContainerRef.current) return;

		const { x, y } = getClickPos(event.target as HTMLDivElement, event.clientX, event.clientY);
		mouseFirstDownPos = { x, y };
		event.preventDefault();
	};

	const handleMouseMove: MouseEventHandler<HTMLDivElement> = (event) => {
		if (!isDrawing || !squareElement) {
			if (mouseFirstDownPos.x === 0 && mouseFirstDownPos.y === 0) return;
			isDrawing = true;

			squareElement = document.createElement("div");
			squareElement.style.position = "absolute";
			squareElement.style.backgroundColor = "transparent";
			squareElement.style.border = "3px solid #fc2847";
			squareElement.style.borderRadius = "4px";
			squareElement.style.pointerEvents = "none";
			imageContainerRef.current.appendChild(squareElement);
		}

		const { x, y } = getClickPos(imageContainerRef.current, event.clientX, event.clientY);

		const width = Math.abs(x - mouseFirstDownPos.x);
		const height = Math.abs(y - mouseFirstDownPos.y);

		squareElement.style.left = `${Math.min(x, mouseFirstDownPos.x)}%`;
		squareElement.style.top = `${Math.min(y, mouseFirstDownPos.y)}%`;
		squareElement.style.width = `${width}%`;
		squareElement.style.height = `${height}%`;
	};

	const removeDrawingObject = () => {
		if (!isDrawing || !squareElement) return;
		mouseFirstDownPos = { x: 0, y: 0 };
		imageContainerRef.current.removeChild(squareElement);
		squareElement = null;
		isDrawing = false;
	};

	const handleMouseUp: MouseEventHandler<HTMLDivElement> = (event) => {
		if (mouseFirstDownPos.x === 0 && mouseFirstDownPos.y === 0) return;
		const imageContainerRect = imageContainerRef.current.getBoundingClientRect();
		const { x, y } = getClickPos(event.target as HTMLDivElement, event.clientX, event.clientY);

		if (!isDrawing && x === mouseFirstDownPos.x && y === mouseFirstDownPos.y) {
			createChildren(ImageObjectTypes.Annotation, x, y);
		} else if (isDrawing && squareElement && event.target === imageContainerRef.current) {
			const pixelFirstDownPosX = (mouseFirstDownPos.x / 100) * imageContainerRect.width;
			const pixelFirstDownPosY = (mouseFirstDownPos.y / 100) * imageContainerRect.height;
			const pixelCurrentPosX = (x / 100) * imageContainerRect.width;
			const pixelCurrentPosY = (y / 100) * imageContainerRect.height;

			if (
				Math.abs(pixelCurrentPosX - pixelFirstDownPosX) >= MINIMUM_SQUARE_SIZE &&
				Math.abs(pixelCurrentPosY - pixelFirstDownPosY) >= MINIMUM_SQUARE_SIZE
			)
				createChildren(
					ImageObjectTypes.Square,
					parseFloat(squareElement.style.left),
					parseFloat(squareElement.style.top),
					Math.abs(parseInt(squareElement.style.width, 10)),
					Math.abs(parseInt(squareElement.style.height, 10)),
				);
		}

		removeDrawingObject();
	};

	const createChildren = (type: ImageObjectTypes, x?: number, y?: number, w?: number, h?: number) => {
		if (cropEnabled) return;

		switch (type) {
			case ImageObjectTypes.Annotation: {
				const annotationObject: AnnotationObject = {
					type: ImageObjectTypes.Annotation,
					x: x ?? 50,
					y: y ?? 50,
					text: "",
					direction: "top-left",
				};

				addElement(annotationObject);
				break;
			}
			case ImageObjectTypes.Square: {
				const squareObject: SquareObject = {
					type: ImageObjectTypes.Square,
					x: x ?? 50,
					y: y ?? 50,
					w: w ?? 25,
					h: h ?? 25,
					text: "",
					direction: "top-left",
				};

				addElement(squareObject);
				break;
			}
		}
	};

	const clearSelected: MouseEventHandler<HTMLDivElement> = (event) => {
		if (selectedIndex === undefined) return;

		const selectedElement = document.getElementById(`object/${selectedIndex}`);
		const target = event.target as HTMLDivElement;

		if (!selectedElement || selectedElement === target || target !== imageContainerRef.current) return;

		selectElement(null);
	};

	const toggleCropper = (): boolean => {
		const image = imgRef.current;

		selectElement(null);
		setCropEnabled(!cropEnabled);

		if (cropEnabled) {
			cropImage({ image, imageSize, crop: curCrop });
			resetUpdateArea();
			toggleAnimate();

			changeData(0, "image", { src: src, crop: prevCrop, objects: prevElements });

			setElements(() => {
				const newElements = [...prevElements];
				setPrevElements(null);

				return newElements;
			});
		}

		if (!cropEnabled) {
			setPrevElements(() => {
				const newElements = [...elements];
				setElements([]);

				return newElements;
			});
			setElements([]);
			restoreImage(image, imageSize);
			handleUpdateArea(curCrop);
			setPrevCrop(curCrop);
		}

		return true;
	};

	const toggleAnimate = () => {
		const image = imgRef.current;
		const imageContainer = imageContainerRef.current;
		const modalContainer = imageContainer.parentElement;

		modalContainer.classList.toggle("animate");
		imageContainer.classList.toggle("animate");
		image.classList.toggle("animate");
	};

	const resetCropper = () => {
		const image = imgRef.current;
		setCropEnabled(() => {
			setElements(elements);
			cropImage({ image, imageSize, crop: prevCrop });
			resetUpdateArea();
			toggleAnimate();

			setCrop(prevCrop);
			setElements(() => {
				const newElements = [...prevElements];
				setPrevElements(null);

				return newElements;
			});

			setPrevCrop(null);
			return false;
		});
	};

	const changeData = (index: number, type: "image" | "object", data: ImageProps | ImageObject, newIndex?: number) => {
		const changes = [...additions];
		changes.push({ type, newIndex, index, data });
		setAdditions(changes);
	};

	const revertAdditions = (changes: AdditionData) => {
		if (changes === undefined) return;

		if (changes.type === "object") {
			const updatedElements = [...elements];
			if (!changes.data) removeObject(changes.index, false);
			else {
				if (changes.newIndex) {
					[updatedElements[changes.index], updatedElements[changes.newIndex - 1]] = [
						updatedElements[changes.newIndex - 1],
						updatedElements[changes.index],
					];
				} else updatedElements[changes.index] = changes.data as ImageObject;

				setElements(updatedElements);
			}
		} else if (changes.type === "image") {
			const data = changes.data as ImageProps;
			setCrop(() => {
				cropImage({ image: imgRef.current, imageSize, crop: data.crop });
				resetUpdateArea();
				return data.crop;
			});
			setElements(data.objects);
			setPrevCrop(null);
		}

		const newAdditions = [...additions];
		newAdditions.splice(newAdditions.length - 1, 1);
		setAdditions(newAdditions);
		selectElement(null);
	};

	// biome-ignore lint/suspicious/noExplicitAny: pre-existing loose type; this change only swaps the close icon
	const isDataEqual = (data: any, element: ImageObject) => {
		for (const key in data) {
			if (data[key] !== element?.[key]) {
				return false;
			}
		}
		return true;
	};

	// biome-ignore lint/suspicious/noExplicitAny: pre-existing loose type; this change only swaps the close icon
	const setElementData = (index: number, data: any) => {
		const prevData = [...elements];
		const updatedElements = [...prevData];
		const element = updatedElements[index];

		if (isDataEqual(data, element)) return;

		updatedElements[index] = { ...element, ...data };
		setElements(updatedElements);
		changeData(index, "object", prevData[index]);
	};

	const changeDirection = (index: number, direction: DirectionType) => {
		setElementData(index, { direction });
		setCurDirection(direction);
	};

	const changeIndex = (index: number, newIndex: number) => {
		if (index === newIndex - 1 || !elements?.[index] || !elements?.[newIndex - 1]) return;
		setElements((prevElements) => {
			const newElements = [...prevElements];
			changeData(index, "object", newElements[index], newIndex);
			[newElements[index], newElements[newIndex - 1]] = [newElements[newIndex - 1], newElements[index]];
			selectElement(newIndex - 1);
			return newElements;
		});
	};

	const removeObject = (index: number, save: boolean) => {
		setElements((prevElements) => {
			selectElement(null);
			const newElements = [...prevElements];
			if (save) changeData(index, "object", newElements[index]);
			newElements.splice(index, 1);
			return newElements;
		});
	};

	const changeText = (index: number, text: string) => {
		setElementData(index, { text });
		setTooltipText(text);
	};

	const resetUpdateArea = () => {
		const imageContainer = imageContainerRef.current;
		const modalContainer = imageContainer.parentElement;

		modalContainer.style.position = "relative";
		modalContainer.style.left = "50%";
		modalContainer.style.top = "50%";
	};

	const handleUpdateArea = (crop: Crop, callback?: () => void) => {
		const imageContainer = imageContainerRef.current;
		const modalContainer = imageContainer.parentElement;
		const parentContainer = modalContainer.parentElement;

		const modalRect = modalContainer.getBoundingClientRect();
		const parentRect = parentContainer.getBoundingClientRect();

		const cropCenterX = modalRect.left + ((crop.x + crop.w / 2) * modalRect.width) / 100;
		const cropCenterY = modalRect.top + ((crop.y + crop.h / 2) * modalRect.height) / 100;

		const viewportCenterX = parentRect.left + parentRect.width / 2;
		const viewportCenterY = parentRect.top + parentRect.height / 2;

		const offsetX = viewportCenterX - cropCenterX;
		const offsetY = viewportCenterY - cropCenterY;

		modalContainer.style.position = "absolute";
		modalContainer.style.left = `${modalContainer.offsetLeft + offsetX}px`;
		modalContainer.style.top = `${modalContainer.offsetTop + offsetY}px`;

		if (callback) callback();
	};

	const onKeyDown = (ev: KeyboardEvent) => {
		const char = ev.key;
		const target = ev.target as HTMLElement;

		const isUndo = (ev.ctrlKey || ev.metaKey) && char === "z";
		if (isUndo) {
			if (lastKeypress !== char && additions.length > 0) {
				revertAdditions(additions[additions.length - 1]);
			}

			return ev.preventDefault();
		}
		if (char === "Escape") return closeEditor();
		if (char === "Backspace" && target.nodeName !== "INPUT") return removeObject(selectedIndex, true);
		setLastKeypress(char);
	};

	const closeEditor = (force?: boolean) => {
		if (cropEnabled) return;
		if (force || additions.length === 0) {
			window.removeEventListener("keydown", onKeyDown);
			containerRef.current.remove();
		} else if (additions.length > 0) setShowWarning(true);
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: pre-existing dependency list; this change only swaps the close icon
	useEffect(() => {
		window.addEventListener("keydown", onKeyDown);

		return () => {
			window.removeEventListener("keydown", onKeyDown);
		};
	}, [lastKeypress, additions, selectedIndex]);

	const handleOnLoad: ReactEventHandler<HTMLImageElement> = (e) => {
		const target = e.target as HTMLImageElement;
		const parent = target.parentElement;
		const grandparent = parent.parentElement;

		const maxWidth = grandparent.clientWidth;
		const maxHeight = grandparent.clientHeight;

		let currentWidth = target.clientWidth;
		let currentHeight = target.clientHeight;

		if (currentWidth > maxWidth) {
			const widthScaleFactor = maxWidth / currentWidth;
			currentWidth = maxWidth;
			currentHeight = currentHeight * widthScaleFactor;
		}

		if (currentHeight > maxHeight) {
			const heightScaleFactor = maxHeight / currentHeight;
			currentHeight = maxHeight;
			currentWidth = currentWidth * heightScaleFactor;
		}

		setImageSize({ w: currentWidth, h: currentHeight });

		parent.style.width = `${currentWidth}px`;
		parent.style.height = `${currentHeight}px`;

		target.style.width = `${currentWidth}px`;
		target.style.height = `${currentHeight}px`;

		target.style.position = "absolute";

		if (crop) {
			const newImageSize = { w: currentWidth, h: currentHeight };
			const scale = calculateScale(imageContainerRef.current, newImageSize, crop);
			cropImage({
				image: target,
				imageSize: newImageSize,
				crop,
				scale,
			});
			resetUpdateArea();
		}
		setIsLoaded(true);
	};

	const openWarningModal = () => {
		ModalToOpenService.setValue<ComponentProps<typeof UnsavedChangesModal>>(ModalToOpen.UnsavedChangesModal, {
			isOpen: showWarning,
			onOpenChange: setShowWarning,
			onSave: () => saveData(true),
			onDontSave: () => closeEditor(true),
		});
	};

	// biome-ignore lint/correctness/useExhaustiveDependencies: pre-existing dependency list; this change only swaps the close icon
	useEffect(() => {
		if (showWarning) return openWarningModal();
		ModalToOpenService.resetValue();
	}, [showWarning]);

	return (
		<>
			<div
				className={cn(
					"fixed top-0 left-0 z-[var(--z-index-ui-kit-modal)] h-screen w-screen bg-[var(--color-modal-overlay-style-bg)]",
					"[&_.animate]:transition-all [&_.animate]:duration-500 [&_.animate]:ease-[ease]",
					"[&_input[type=number]::-webkit-inner-spin-button]:appearance-none [&_input[type=number]::-webkit-outer-spin-button]:appearance-none",
					"[&_img]:pointer-events-none [&_img]:select-none",
					"[&_.selected]:content-center [&_.selected]:outline-2 [&_.selected]:outline-[var(--color-focus)] [&_.selected]:outline-solid",
					className,
				)}
				id="image-editor-container"
				onClick={clearSelected}
				onMouseDown={(event) =>
					(event.target as HTMLDivElement)?.id === "image-editor-container" && closeEditor()
				}
				onMouseUp={handleMouseUp}
				ref={containerRef}
			>
				<span
					className="absolute top-0 right-0 flex cursor-pointer pt-[1.2em] pr-[1.2em] text-[length:var(--big-icon-size)] text-[var(--color-active-white)] transition-all duration-250 ease-[ease] hover:text-[var(--color-active-white-hover)] max-sm:hidden"
					onClick={() => closeEditor()}
				>
					<Icon icon="x" size="em" />
				</span>

				<div
					className="relative top-1/2 left-1/2 h-max max-h-[90vh] w-max max-w-[90vw] [transform:translate(-50%,-50%)]"
					draggable="false"
					onDragStart={(e) => e.preventDefault()}
					onMouseDown={handleMouseDown}
					onMouseMove={handleMouseMove}
				>
					<ImageCropper
						crop={curCrop}
						cropEnabled={cropEnabled}
						handleUpdateArea={handleUpdateArea}
						parentRef={imageContainerRef}
						setCrop={setCrop}
					/>
					<div className="relative overflow-hidden" ref={imageContainerRef}>
						<img
							alt=""
							className="relative h-auto w-auto"
							draggable="false"
							onDragStart={(e) => e.preventDefault()}
							onLoad={handleOnLoad}
							ref={imgRef}
							src={src}
							style={style}
						/>
						{isLoaded && (
							<ObjectRenderer
								changeData={setElementData}
								editable={true}
								imageRef={imgRef}
								objects={elements}
								onClick={selectElement}
								parentRef={imageContainerRef}
								percentToPx
								selectedIndex={selectedIndex}
							/>
						)}
					</div>
				</div>

				{src && (
					<div className="absolute bottom-4 left-1/2 mt-2 flex flex-col items-center gap-1 [transform:translateX(-50%)]">
						{selectedIndex !== null && (
							<AnnotationMenu
								changeDirection={changeDirection}
								curDirection={curDirection}
								index={selectedIndex}
								maxIndex={elements.length}
								remove={removeObject}
								setIndex={changeIndex}
								setTooltipText={changeText}
								tooltipText={tooltipText}
							/>
						)}

						{cropEnabled && (
							<ModalLayoutDark>
								<ButtonsLayout>
									<>
										<Button icon={"check"} onClick={toggleCropper} text={messages.apply} />
										<Button icon={"x"} onClick={resetCropper} text={messages.cancel} />
									</>
								</ButtonsLayout>
							</ModalLayoutDark>
						)}

						<ModalLayoutDark>
							<ButtonsLayout>
								<Button
									icon={"circle-arrow-out-up-left"}
									onClick={() => createChildren(ImageObjectTypes.Annotation)}
									tooltipText={messages.addAnnotation}
								/>
								<Button
									icon={"scan"}
									onClick={() => createChildren(ImageObjectTypes.Square)}
									tooltipText={messages.addSquare}
								/>

								<div className="divider" />
								<Button
									icon={"crop"}
									isActive={cropEnabled || (curCrop.w < 99 && curCrop.h < 99)}
									onClick={cropEnabled ? resetCropper : toggleCropper}
									tooltipText={messages.cropImage}
								/>

								<div className="divider" />
								<Button
									hidden={!src}
									icon={"save"}
									onClick={() => saveData(true)}
									text={messages.saveAndExit}
								/>
							</ButtonsLayout>
						</ModalLayoutDark>
					</div>
				)}
			</div>
		</>
	);
};

export default ImageEditor;
