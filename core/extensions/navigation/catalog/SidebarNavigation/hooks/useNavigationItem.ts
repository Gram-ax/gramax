import { useNavigationTreeStore } from "../store/navigationTreeStore";
import { EMPTY_IDS } from "../utils/ids";

export const useNavigationItem = (id: string) => {
	const { data, children, open, isSelected, isMultiSelected, toggleExpanded, select } = useNavigationTreeStore(
		(s) => ({
			data: s.flatIndex[id],
			children: s.childrenMap[id] ?? EMPTY_IDS,
			open: s.expanded.has(id),
			isSelected: s.selectedId === id,
			isMultiSelected: s.multiSelectedIds.has(id),
			toggleExpanded: s.toggleExpanded,
			select: s.select,
		}),
	);

	return { data, children, open, isSelected, isMultiSelected, toggleExpanded, select };
};
