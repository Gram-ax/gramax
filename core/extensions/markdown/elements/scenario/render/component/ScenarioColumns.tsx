import { cn } from "@core-ui/utils/cn";
import t from "@ext/localization/locale/translate";
import { scenarioChrome } from "@ext/markdown/elements/scenario/render/logic/scenarioChrome";
import {
	DEFAULT_MAP_SHARE,
	MAX_MAP_SHARE,
	MIN_MAP_SHARE,
} from "@ext/markdown/elements/scenario/render/logic/scenarioMapViewStore";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@ui-kit/Resizable";
import { type ElementRef, type ReactElement, type ReactNode, useRef } from "react";

const percent = (share: number) => share * 100;
// The panels' own overflow would clip the outlines and toolbars of the steps; min-w-0 keeps them shrinkable.
const visible = { overflow: "visible" };

interface ScenarioColumnsProps {
	steps: ReactNode;
	map: ReactNode;
	/** On a narrow screen the map is under the steps, and only when asked for. */
	mapOpen: boolean;
}

/** The steps and the map side by side, split by the kit's resize handle; on a narrow screen one under the other. */
const ScenarioColumns = ({ steps, map, mapOpen }: ScenarioColumnsProps): ReactElement => {
	const mapPanel = useRef<ElementRef<typeof ResizablePanel>>(null);

	return (
		<ResizablePanelGroup
			// The kit keeps the reader's split in the browser and restores it after mounting: the server's default split hydrates as drawn.
			autoSaveId="scenario-map"
			className="max-md:!flex-col max-md:gap-4"
			direction="horizontal"
			style={visible}
		>
			<ResizablePanel
				className="min-w-0 max-md:!flex-auto"
				defaultSize={percent(1 - DEFAULT_MAP_SHARE)}
				order={0}
				style={visible}
			>
				{steps}
			</ResizablePanel>
			<ResizableHandle
				aria-label={t("editor.scenario.map-width")}
				className="mx-2 max-md:hidden"
				data-qa="qa-scenario-map-resizer"
				onDoubleClick={() => mapPanel.current?.resize(percent(DEFAULT_MAP_SHARE))}
			/>
			<ResizablePanel
				className={cn("min-w-0 max-md:!flex-auto", !mapOpen && "max-md:hidden")}
				contentEditable={false}
				defaultSize={percent(DEFAULT_MAP_SHARE)}
				maxSize={percent(MAX_MAP_SHARE)}
				minSize={percent(MIN_MAP_SHARE)}
				order={1}
				ref={mapPanel}
				style={visible}
				suppressContentEditableWarning
				{...scenarioChrome}
			>
				{map}
			</ResizablePanel>
		</ResizablePanelGroup>
	);
};

export default ScenarioColumns;
