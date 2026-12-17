import type { ReactElement, ReactNode } from "react";

interface ScenarioHeaderProps {
	title: string;
	/** The editor puts its input here; the portal shows the title as text. */
	titleSlot?: ReactNode;
	/** The editor selects the scenario on a press in the header outside its title input. */
	onPress?: () => void;
}

/** The scenario's name as a heading of the article, so the block reads as part of the text. */
const ScenarioHeader = ({ title, titleSlot, onPress }: ScenarioHeaderProps): ReactElement => {
	const name = titleSlot ?? title;
	if (!name) return null;
	return (
		<div
			className="scenario-header mb-2 flex items-baseline gap-2"
			contentEditable={false}
			// The editor leaves presses here to the scenario, as on its path and map
			data-scenario-chrome={onPress ? "" : undefined}
			data-search-ignore=""
			onMouseDown={(event) => {
				if (!onPress || event.target instanceof HTMLInputElement) return;
				event.preventDefault();
				onPress();
			}}
			suppressContentEditableWarning
		>
			<h3 className="scenario-title min-w-0 !mb-0 !mt-0 leading-tight text-primary-fg">{name}</h3>
		</div>
	);
};

export default ScenarioHeader;
