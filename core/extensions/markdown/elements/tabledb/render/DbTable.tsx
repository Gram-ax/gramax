/** biome-ignore-all lint/style/noRestrictedImports: it's ok */
/** biome-ignore-all lint/style/useNamingConvention: it's ok */

import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import { getLocalizedString } from "@components/libs/utils";
import { useUiLanguage } from "@core-ui/ContextServices/Language";
import styled from "@emotion/styled";
import t from "@ext/localization/locale/translate";
import DiagramError from "@ext/markdown/elements/diagrams/component/DiagramError";
import type { Table, TableWithRefs } from "@ext/tableDB/table";
import { Icon } from "@ui-kit/Icon";
import { Popover, PopoverContent, PopoverTrigger } from "@ui-kit/Popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@ui-kit/Tooltip";
import { useState } from "react";

interface TableDBProps {
	object: Table | TableWithRefs;
	error?: { message: string; stack: string };
	className?: string;
}

export const TableDB = ({ object, error, className }: TableDBProps) => {
	const lang = useUiLanguage();
	const [openRefKey, setOpenRefKey] = useState<string | null>(null);

	if (error) return <DiagramError error={error} title={t("diagram.error.tabledb-render-failed")} />;

	if (!object) return <SpinnerLoader height={75} width={75} />;

	const table = (code: string, refTable?: Table, refKey?: string) => {
		if (!refTable || !refKey) {
			return (
				<code>
					<Icon icon="table" size="em" />
					<span>{code}</span>
				</code>
			);
		}

		return (
			<Popover
				onOpenChange={(open) => setOpenRefKey((prev) => (open ? refKey : prev === refKey ? null : prev))}
				open={openRefKey === refKey}
			>
				<PopoverTrigger asChild>
					<code className="refTable">
						<Icon icon="table" size="em" />
						<span>{code}</span>
					</code>
				</PopoverTrigger>
				<PopoverContent>
					<div className={className}>
						<div className="scroll article">
							<TableDB object={refTable} />
						</div>
					</div>
				</PopoverContent>
			</Popover>
		);
	};

	return (
		<div className={className} contentEditable={false} data-type="dbtable">
			<h3>
				{table(object.code)} <span>{getLocalizedString(object.title, lang)}</span>
			</h3>
			<div className="subtitle" dangerouslySetInnerHTML={{ __html: object.subtitle }} />
			<div
				className="description"
				dangerouslySetInnerHTML={{
					__html: getLocalizedString(object.description, lang),
				}}
			/>
			<table className="fields">
				<colgroup>
					<col style={{ width: "30%" }} />
					<col style={{ width: "30%" }} />
					<col style={{ width: "30%" }} />
				</colgroup>
				<thead>
					<tr>
						<th>{t("field")}</th>
						<th>{t("type")}</th>
						<th>{t("description")}</th>
					</tr>
				</thead>
				<tbody>
					{object.fields.map((field) => {
						return (
							<tr key={field.code}>
								<td>
									<div className="field-code">
										<code>
											{field.code}
											{!field.nullable && (
												<Tooltip>
													<TooltipTrigger asChild>
														<span className="required">*</span>
													</TooltipTrigger>
													<TooltipContent>NOT NULL</TooltipContent>
												</Tooltip>
											)}
										</code>
										{field.primary && (
											<code>
												<Icon icon="key-round" size="em" />
												&nbsp;PK
											</code>
										)}
										{field.refObject && (
											<div className="fk">
												<Tooltip>
													<TooltipTrigger asChild>
														<span className="inline-flex">
															<Icon icon="arrow-right-to-line" size="em" />
														</span>
													</TooltipTrigger>
													<TooltipContent>{t("foreign-key")}</TooltipContent>
												</Tooltip>
												<span>
													{table(
														field.refObject,
														(object as TableWithRefs).refs
															? (object as TableWithRefs).refs[field.code]
															: null,
														field.code,
													)}
												</span>
											</div>
										)}
									</div>
								</td>
								<td>{field.sqlType && <code>{field.sqlType}</code>}</td>
								<td>
									{(field.title || field.refObject) && (
										<div className="title">
											{getLocalizedString(field.title, lang) || field.refObject}
										</div>
									)}
									{field.default && (
										<div>
											Default: <code>{field.default}</code>
										</div>
									)}
									{getLocalizedString(field.description, lang) && (
										<div
											className="description"
											dangerouslySetInnerHTML={{
												__html: getLocalizedString(field.description, lang),
											}}
										/>
									)}
								</td>
							</tr>
						);
					})}
				</tbody>
			</table>
		</div>
	);
};

export default styled(TableDB)`
	margin: 1em 0;
	.fields {
		display: table;
		font-size: 14px;

		.description {
			font-size: 0.9em;
			margin-top: 1em;
		}
	}

	.field-code {
		display: flex;
		align-items: center;
		flex-wrap: wrap;
		gap: 0.5em;
	}

	code {
		margin: 0;
		display: inline-flex;
		align-items: center;
	}

	.required {
		color: red;
		font-weight: bold;
		margin-left: 2px;
		vertical-align: 2px;
	}

	.pk {
		font-family: "Roboto Mono", Consolas, monospace;
		display: inline-block;
		margin-left: 0.5em;
		color: var(--color-article-text);
		border-radius: var(--radius-small);
		background: var(--color-code-bg);
		padding: 2px 6px;

		.icon {
			margin: 0 0.3em 0 0;
			vertical-align: 1px;
			font-size: 12px;
		}
	}

	.fk {
		display: flex;
		flex-direction: row;
		align-content: center;
		align-items: center;

		code {
			margin: 0 0.3em 0 0;
			display: inline-flex;
			align-items: center;
			white-space: nowrap;
		}
	}

	h3 {
		margin-top: 0;
	}

	h3 code {
		font-size: 17px;

		.icon {
			vertical-align: baseline;
		}
	}

	.title {
	}

	.description {
		font-size: 0.9em;
	}

	.scroll {
		padding: 20px;
		overflow-y: auto;
		max-height: 600px;
		color: var(--color-article-text);
		background: var(--color-article-bg);
		box-shadow: var(--shadows-changeable-deeplight);
	}

	.refTable {
		cursor: pointer;
	}

	.refTable:hover {
		text-decoration: underline;
	}
`;
