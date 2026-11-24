import { useCatalogPropsStore } from "@core-ui/stores/CatalogPropsStore/CatalogPropsStore.provider";
import t from "@ext/localization/locale/translate";
import ViewButton from "@ext/markdown/elements/view/edit/components/Helpers/ViewButton";
import type { ViewSettings } from "@ext/markdown/elements/view/models/ViewSettings";
import { PropertyTypes } from "@ext/properties/models";
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@ui-kit/Dropdown";

interface GanttDatesProps {
	select: string[];
	updateAttributes: (attributes: Partial<ViewSettings>) => void;
}

const SLOTS = [
	{ key: "start", icon: "calendar-arrow-up" },
	{ key: "end", icon: "calendar-check" },
] as const;

// A Gantt keeps its start and end properties in `select`. The first one chosen fills both places, so the view
// always holds two dates and a chart of one-day bars until the other is picked.
const GanttDates = ({ select, updateAttributes }: GanttDatesProps) => {
	const dateProperties = useCatalogPropsStore(
		(state) => state.data.properties.filter((property) => property.type === PropertyTypes.date),
		"shallow",
	);
	const isDate = (id?: string) => dateProperties.some((property) => property.id === id);

	const choose = (slot: number, id: string) => {
		const next = [0, 1].map((place) => (isDate(select[place]) ? select[place] : id));
		next[slot] = id;
		updateAttributes({ select: next });
	};

	return (
		<>
			{SLOTS.map(({ key, icon }, slot) => (
				<ViewButton icon={icon} key={key} tooltipText={t(`properties.view.gantt.${key}`)}>
					<DropdownMenuRadioGroup
						indicatorIconPosition="end"
						onValueChange={(id) => choose(slot, id)}
						value={isDate(select[slot]) ? select[slot] : undefined}
					>
						{dateProperties.map((property) => (
							<DropdownMenuRadioItem key={property.id} value={property.id}>
								{property.name}
							</DropdownMenuRadioItem>
						))}
					</DropdownMenuRadioGroup>
				</ViewButton>
			))}
		</>
	);
};

export default GanttDates;
