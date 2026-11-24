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
import { GROUP_ID_PREFIX } from "./ids";

/** Arrows hop a section between section slots; an item moves step by step and `planDrop` places it, as for a pointer. */
export const homeKeyboardCoordinates: KeyboardCoordinateGetter = (event, args) =>
	String(args.active).startsWith(GROUP_ID_PREFIX)
		? sortableKeyboardCoordinates(event, args)
		: defaultKeyboardCoordinateGetter(event, args);

export const useHomeDndSensors = () =>
	useSensors(
		useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
		useSensor(KeyboardSensor, { coordinateGetter: homeKeyboardCoordinates }),
	);

export const cardDropAnimation = {
	sideEffects: defaultDropAnimationSideEffects({ styles: { active: { opacity: "0" } } }),
};
