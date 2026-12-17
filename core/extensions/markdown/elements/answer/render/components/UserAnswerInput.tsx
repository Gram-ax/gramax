import t from "@ext/localization/locale/translate";
import type { QuizUser } from "@ext/markdown/elements/answer/types";
import { useQuestionsStore } from "@ext/markdown/elements/question/render/logic/QuestionsProvider";
import { useIsGuest } from "@ext/quiz/hooks/useIsGuest";
import { useQuizUserSearch } from "@ext/quiz/hooks/useQuizUserSearch";
import { AsyncSearchSelect, type LoadOptionsParams } from "@ui-kit/AsyncSearchSelect";
import { MultiSelect } from "@ui-kit/MultiSelect";
import { renderPersonOption } from "@ui-kit/PersonLabel";
import { useCallback } from "react";
import { shallow } from "zustand/shallow";

type UserOption = { value: string; label: string; user: QuizUser };

type UserAnswerInputProps = { questionId: string; answerId: string };

const NO_USERS: QuizUser[] = [];

const toOption = (user: QuizUser): UserOption => ({
	value: user.email,
	label: `${user.name} ${user.email}`.trim(),
	user,
});

const renderUserOption = renderPersonOption(({ user }: UserOption) => ({ name: user.name, mail: user.email }));

const useLoadUserOptions = (selected: QuizUser[]) => {
	const searchUsers = useQuizUserSearch();

	return useCallback(
		async ({ searchQuery }: LoadOptionsParams) => {
			let users: QuizUser[];
			try {
				users = await searchUsers(searchQuery);
			} catch {
				// ics-ui-kit shows a thrown error's message in place of `errorText`
				throw new Error();
			}
			const taken = new Set(selected.map((user) => user.email));
			return { options: users.filter((user) => !taken.has(user.email)).map(toOption) };
		},
		[searchUsers, selected],
	);
};

const UserAnswerSelect = ({ questionId, answerId, locked }: UserAnswerInputProps & { locked: boolean }) => {
	const { selected, multiple, answering, replaceSelectedAnswers } = useQuestionsStore(
		(store) => ({
			selected: (store.questions[questionId]?.selectedAnswers[answerId] as QuizUser[] | undefined) ?? NO_USERS,
			multiple: !!store.questions[questionId]?.multiple,
			answering: store.state.type === "answering",
			replaceSelectedAnswers: store.replaceSelectedAnswers,
		}),
		shallow,
	);
	const loadOptions = useLoadUserOptions(selected);
	const disabled = !answering || locked;

	const save = (users: QuizUser[]) => replaceSelectedAnswers(questionId, { [answerId]: users });

	return multiple ? (
		<MultiSelect
			disabled={disabled}
			emptyText={t("quiz.user.not-found")}
			errorText={t("enterprise.admin.search-error")}
			loadOptions={loadOptions}
			onChange={(options) => save(options.map((option) => option.user))}
			onClear={() => save([])}
			placeholder={t("quiz.user.placeholder")}
			renderOption={renderUserOption}
			value={selected.map(toOption)}
		/>
	) : (
		<AsyncSearchSelect
			disabled={disabled}
			emptyText={t("quiz.user.not-found")}
			errorText={t("enterprise.admin.search-error")}
			loadOptions={loadOptions}
			onChange={(option) => save(option ? [(option as UserOption).user] : [])}
			onClear={() => save([])}
			placeholder={t("quiz.user.placeholder")}
			renderOption={(data) => renderUserOption({ ...data, option: data.option as UserOption })}
			value={selected[0] ? toOption(selected[0]) : null}
		/>
	);
};

export const UserAnswerInput = (props: UserAnswerInputProps) => {
	const isGuest = useIsGuest();
	if (!isGuest) return <UserAnswerSelect {...props} locked={false} />;

	return (
		<div className="flex flex-col gap-1">
			<UserAnswerSelect {...props} locked />
			<span className="text-xs text-muted">{t("quiz.user.signed-in-only")}</span>
		</div>
	);
};
