import t from "@ext/localization/locale/translate";
import CodeBlock from "@ext/markdown/elements/codeBlockLowlight/render/component/CodeBlock";
import { Collapsible, CollapsibleButtonTrigger, CollapsibleContent } from "@ui-kit/Collapsible";
import { useState } from "react";

export const AgentErrorDetails = ({ details }: { details: string }) => {
	const [open, setOpen] = useState(false);

	return (
		<Collapsible className="col-span-2 col-start-2 min-w-0" onOpenChange={setOpen} open={open}>
			<CollapsibleButtonTrigger open={open}>{t("technical-details")}</CollapsibleButtonTrigger>
			<CollapsibleContent>
				<CodeBlock className="mt-2 text-xs [&_.child-wrapper]:!whitespace-pre-wrap [&_.child-wrapper]:break-all">
					{details}
				</CodeBlock>
			</CollapsibleContent>
		</Collapsible>
	);
};
