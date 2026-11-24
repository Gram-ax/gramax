import t from "@ext/localization/locale/translate";
import { ChecklistFilter } from "@ext/review/components/Filters/ChecklistFilter";
import { useReviewAuthors } from "@ext/review/logic/hooks/useReviewAuthors";
import { useMemo } from "react";

interface ReviewAuthorsFilterProps {
	selectedEmails: string[] | null;
	onChange: (emails: string[] | null) => void;
}

export const ReviewAuthorsFilter = ({ selectedEmails, onChange }: ReviewAuthorsFilterProps) => {
	const { authors, isLoading } = useReviewAuthors();
	const options = useMemo(() => authors.map(({ email, name }) => ({ id: email, name })), [authors]);

	return (
		<ChecklistFilter
			isLoading={isLoading}
			onChange={onChange}
			options={options}
			placeholder={t("editor.modes.filters.authors.placeholder")}
			selected={selectedEmails}
		/>
	);
};
