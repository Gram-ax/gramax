import { BranchDropdownSelect } from "@ext/git/actions/Branch/components/BranchDropdownSelect";
import type ClientGitBranchData from "@ext/git/actions/Branch/model/ClientGitBranchData";
import t from "@ext/localization/locale/translate";

interface StaticSiteBranchSelectProps {
	branches: ClientGitBranchData[];
	isLoading: boolean;
	value: string;
	onChange: (branch: string) => void;
	disabled: boolean;
	republishes: boolean;
}

export const StaticSiteBranchSelect = ({
	branches,
	isLoading,
	value,
	onChange,
	disabled,
	republishes,
}: StaticSiteBranchSelectProps) => (
	<div className="flex items-center gap-3">
		<span className="shrink-0 text-sm">{t("catalog.share.web-publish.branch")}</span>
		<BranchDropdownSelect
			className="flex-none"
			disabled={disabled}
			emptyText={t("catalog.share.web-publish.no-pushed-branches")}
			isLoading={isLoading}
			note={republishes && t("catalog.share.web-publish.branch-republish")}
			notFoundText={t("catalog.share.web-publish.branches-not-found")}
			onChange={onChange}
			options={branches.map((branch) => ({
				name: branch.name,
				author: branch.lastCommitAuthor,
				date: branch.lastCommitModify,
			}))}
			placeholder={t("catalog.share.web-publish.choose-branch")}
			searchPlaceholder={t("catalog.share.web-publish.search-branch")}
			value={value}
		/>
	</div>
);
