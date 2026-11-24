import ButtonStateService from "@core-ui/ContextServices/ButtonStateService/ButtonStateService";
import t from "@ext/localization/locale/translate";
import type { Editor } from "@tiptap/core";
import { DropdownMenuRadioGroup, DropdownMenuRadioItem } from "@ui-kit/Dropdown";
import { Icon } from "@ui-kit/Icon";

const ScenarioMenuButton = ({ editor }: { editor: Editor }) => {
	const scenario = ButtonStateService.useCurrentAction({ action: "scenario" });

	return (
		<DropdownMenuRadioGroup value={scenario.isActive ? "scenario" : undefined}>
			<DropdownMenuRadioItem
				data-qa="qa-insert-scenario"
				disabled={scenario.disabled}
				onClick={() => editor.chain().focus().setScenario().run()}
				value="scenario"
			>
				<div className="flex w-full items-center gap-2">
					<Icon icon="git-fork" />
					{t("editor.scenario.name")}
				</div>
			</DropdownMenuRadioItem>
		</DropdownMenuRadioGroup>
	);
};

export default ScenarioMenuButton;
