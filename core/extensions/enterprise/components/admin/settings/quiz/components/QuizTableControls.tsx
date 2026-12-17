import { useSettings } from "@ext/enterprise/components/admin/contexts/SettingsContext";
import MetricsExportActionsMenu from "@ext/enterprise/components/admin/settings/metrics/export/MetricsExportActionsMenu";
import { FilterMultiSelect } from "@ext/enterprise/components/admin/settings/quiz/components/filters/QuizFilterMultiSelect";
import type { QuizResultFilter } from "@ext/enterprise/components/admin/settings/quiz/types/QuizComponentTypes";
import { Button } from "@ext/enterprise/components/admin/ui-kit/Button";
import t from "@ext/localization/locale/translate";
import { useCache } from "@ui-kit/MultiSelect";
import { PersonLabel } from "@ui-kit/PersonLabel";
import { HorizontalScrollShadowContainer } from "@ui-kit/ScrollShadowContainer";
import type { SearchSelectOption } from "@ui-kit/SearchSelect";
import { toast } from "@ui-kit/Toast";
import { type Dispatch, memo, type ReactNode, type SetStateAction, useCallback } from "react";
import { useCachedQuizForms } from "../forms/useCachedQuizForms";
import { QuizFilterDropdown } from "./filters/QuizFilterDropdown";

interface TableControlProps {
	filters: QuizTableFilters;
	disabled: boolean;
	setFilters: Dispatch<SetStateAction<QuizTableFilters>>;
	scopedToForm?: boolean;
	leading?: ReactNode;
}

export type QuizTableFilters = {
	users: string[];
	tests: string[];
	result: QuizResultFilter[];
	articleId?: number;
	hash?: string;
	from?: Date;
	to?: Date;
};

export const ALL_QUIZ_RESULTS: QuizResultFilter[] = ["passed", "failed", "none", "timed_out"];

interface MultiSelectFilterProps<T extends keyof QuizTableFilters> extends Omit<TableControlProps, "filters"> {
	filter: QuizTableFilters[T];
}

const TestsSelect = memo((props: MultiSelectFilterProps<"tests">) => {
	const { filter, setFilters, disabled } = props;
	const loadForms = useCachedQuizForms();

	const { loadOptions } = useCache(async () => {
		const titles = await loadForms().then(
			(forms) => [...new Set(forms.map((form) => form.title.trim()))],
			() => {
				toast(t("enterprise.admin.quiz.forms.error"), { status: "error" });
				return [];
			},
		);
		return titles.map((title) => ({ value: title, label: title }));
	});

	const onTestsChange = useCallback(
		(tests: string[]) => {
			setFilters((prev) => ({ ...prev, tests }));
		},
		[setFilters],
	);

	return (
		<FilterMultiSelect
			disabled={disabled}
			emptyPlaceholder={t("enterprise.admin.quiz.filters.tests.empty")}
			existingOptions={filter}
			icon="rows-3"
			loadingPlaceholder={t("enterprise.admin.quiz.filters.tests.loading")}
			loadOptions={loadOptions}
			onAdd={onTestsChange}
			onRemove={onTestsChange}
			searchPlaceholder={t("enterprise.admin.quiz.filters.tests.search")}
			trigger={t("enterprise.admin.tests")}
		/>
	);
});

// An option is labelled by the name, or by the mail when the directory has no name for it.
const renderUserOption = ({ value, label }: SearchSelectOption) => (
	<PersonLabel mail={String(value)} name={label === value ? "" : label} />
);

const UsersSelect = memo((props: MultiSelectFilterProps<"users">) => {
	const { filter, setFilters, disabled } = props;
	const { searchAnsweredUsers, searchUsersByEmails } = useSettings();

	const { loadOptions } = useCache(async (params) => {
		if (!searchAnsweredUsers) return [];
		const mails = (await searchAnsweredUsers(params.searchQuery)).map((user) => user.user_mail.trim());
		const names = new Map((await searchUsersByEmails(mails)).map((user) => [user.email.toLowerCase(), user.name]));
		return mails.map((mail) => ({
			value: mail,
			label: names.get(mail.toLowerCase()) || mail,
		}));
	});

	const onUsersChange = useCallback(
		(users: string[]) => {
			setFilters((prev) => ({ ...prev, users }));
		},
		[setFilters],
	);

	return (
		<FilterMultiSelect
			disabled={disabled}
			emptyPlaceholder={t("enterprise.admin.users.users-not-found")}
			existingOptions={filter}
			icon="users"
			loadingPlaceholder={t("enterprise.admin.quiz.filters.users.loading")}
			loadOptions={loadOptions}
			onAdd={onUsersChange}
			onRemove={onUsersChange}
			renderOption={renderUserOption}
			searchPlaceholder={t("enterprise.admin.quiz.filters.users.search")}
			trigger={t("enterprise.admin.users.users")}
		/>
	);
});

const ResultSelect = memo((props: MultiSelectFilterProps<"result">) => {
	const { filter, setFilters, disabled } = props;

	const onResultChange = useCallback(
		(result: string[]) => {
			setFilters((prev) => ({ ...prev, result: result as QuizResultFilter[] }));
		},
		[setFilters],
	);

	const onClear = useCallback(() => {
		setFilters((prev) => ({ ...prev, result: ALL_QUIZ_RESULTS }));
	}, [setFilters]);

	return (
		<QuizFilterDropdown
			disabled={disabled}
			inverseCounter
			multiple
			onAdd={onResultChange}
			onClear={onClear}
			onRemove={onResultChange}
			options={[
				{ value: "passed", label: t("enterprise.admin.passed") },
				{ value: "failed", label: t("enterprise.admin.failed") },
				{ value: "none", label: t("enterprise.admin.quiz.filters.result.none") },
				{ value: "timed_out", label: t("enterprise.admin.quiz.timed-out") },
			]}
			trigger={t("enterprise.admin.result")}
			value={filter}
		/>
	);
});

const ExportMenu = ({ filters, disabled }: Omit<TableControlProps, "setFilters">) => {
	const { exportQuizResults } = useSettings();

	return (
		<MetricsExportActionsMenu
			disabled={disabled}
			fileName={`quiz-results-${new Date().toISOString().slice(0, 10)}`}
			onExport={(format, locale, signal) => exportQuizResults({ format, filters, locale }, signal)}
			titles={{
				process: t("enterprise.admin.quiz.export.process"),
				error: t("enterprise.admin.quiz.export.error"),
			}}
		/>
	);
};

export const TableControls = (props: TableControlProps) => {
	const { setFilters, filters, disabled, scopedToForm, leading } = props;

	const onClear = useCallback(() => {
		if (filters.users.length === 0 && filters.tests.length === 0 && filters.result.length === 0) return;
		setFilters({ users: [], tests: [], result: ALL_QUIZ_RESULTS });
	}, [filters, setFilters]);

	return (
		<HorizontalScrollShadowContainer contentClassName="gap-2 [&>*]:shrink-0">
			{leading}
			<UsersSelect disabled={disabled} filter={filters.users} setFilters={setFilters} />
			{!scopedToForm && <TestsSelect disabled={disabled} filter={filters.tests} setFilters={setFilters} />}
			<ResultSelect disabled={disabled} filter={filters.result} setFilters={setFilters} />
			<Button
				className="ml-auto shrink-0 whitespace-nowrap"
				disabled={disabled}
				onClick={onClear}
				startIcon="eraser"
				variant="outline"
			>
				{t("clear")}
			</Button>
			{!scopedToForm && <ExportMenu disabled={disabled} filters={filters} />}
		</HorizontalScrollShadowContainer>
	);
};
