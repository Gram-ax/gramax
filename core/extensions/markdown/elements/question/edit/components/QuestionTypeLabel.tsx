import t from "@ext/localization/locale/translate";
import { isSignedInOnly } from "@ext/markdown/elements/question/logic/questionTypeTraits";
import { Icon } from "@ui-kit/Icon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { type MENU_TYPES, toQuestionType } from "../logic/questionTypeMenu";

const SignedInOnlyHint = () => (
	<Tooltip>
		<TooltipTrigger asChild>
			<span className="inline-flex text-muted">
				<Icon icon="info" />
			</span>
		</TooltipTrigger>
		<TooltipContent>{t("editor.question.types.user-signed-in-only")}</TooltipContent>
	</Tooltip>
);

export const QuestionTypeLabel = ({ item }: { item: (typeof MENU_TYPES)[number] }) => (
	<>
		<Icon icon={item.icon} />
		{item.label()}
		{isSignedInOnly(toQuestionType(item.value)) && <SignedInOnlyHint />}
	</>
);
