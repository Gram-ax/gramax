import {
	defaultDropAnimationSideEffects,
	defaultKeyboardCoordinateGetter,
	type KeyboardCoordinateGetter,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { selectHomeLayoutSaving, useHomepageLayoutStore } from "../store/homepageLayoutStore";
import { GROUP_ID_PREFIX } from "./ids";

/** Arrows hop a section between section slots; an item moves step by step and `planDrop` places it, as for a pointer. */
export const homeKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) =>
	String(args.active).startsWith(GROUP_ID_PREFIX)
		? sortableKeyboardCoordinates(event, args)
		: defaultKeyboardCoordinateGetter(event, args);

const disabledSensors: ReturnType<typeof useSensors> = [];
const cancelActiveDrop = () => true;

export const useHomeDndOptions = (coordinateGetter = homeKeyboardCoordinates) => {
	const isSaving = useHomepageLayoutStore(selectHomeLayoutSaving);
	const sensors = useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
		useSensor(KeyboardSensor, { coordinateGetter }),
	);
	return {
		sensors: isSaving ? disabledSensors : sensors,
		cancelDrop: isSaving ? cancelActiveDrop : undefined,
	};
};

export const cardDropAnimation = {
	sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0" } } }),
};
