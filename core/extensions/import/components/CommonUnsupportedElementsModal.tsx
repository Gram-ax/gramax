import SpinnerLoader from "@components/Atoms/SpinnerLoader";
import type { UnsupportedElements } from "@ext/import/model/UnsupportedElements";
import t from "@ext/localization/locale/translate";
import { Button } from "@ui-kit/Button";
import { Dialog, DialogBody, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@ui-kit/Dialog";
import { Icon } from "@ui-kit/Icon";

interface CommonUnsupportedElementsModalProps {
	open: boolean;
	unsupportedElements: UnsupportedElements[];
	isLoading?: boolean;
	title?: string;
	description?: string;
	firstColumnTitle?: string;
	secondColumnTitle?: string;
	onOpenChange: (open: boolean) => void;
	renderArticleLink: (article: { title: string; link: string }) => JSX.Element;
	onContinue: () => void;
}

const CommonUnsupportedElementsModal = (props: CommonUnsupportedElementsModalProps) => {
	const {
		open,
		onOpenChange,
		unsupportedElements,
		onContinue,
		isLoading,
		renderArticleLink,
		title,
		description,
		firstColumnTitle,
		secondColumnTitle = t("element"),
	} = props;

	return (
		<Dialog onOpenChange={onOpenChange} open={open}>
			<DialogContent showCloseButton={false}>
				<DialogHeader className="flex gap-4" style={{ border: "unset" }}>
					<Icon className="text-status-warning" icon="circle-alert" size="xl" />
					<DialogTitle className="text-lg text-status-warning font-medium">{title}</DialogTitle>
				</DialogHeader>
				<DialogBody className="flex flex-row items-start gap-4 lg:py-6">
					<div />
					<div className="flex flex-row gap-6 space-y-2" style={{ marginTop: "-1.5rem" }}>
						<div />
						<div className="article" style={{ background: "transparent" }}>
							{description && <p style={{ margin: "0" }}>{description}</p>}
							<table className="table! mt-[0.75em] [&_tr:hover]:bg-[unset]! [&_td]:align-middle! [&_th]:align-middle! [&_td[rowspan]]:align-top! [&_td[colspan]]:align-top!">
								<colgroup>
									<col width="50%" />
									<col width="50%" />
								</colgroup>
								<thead>
									<tr>
										<th className="font-medium">{firstColumnTitle}</th>
										<th className="font-medium">{secondColumnTitle}</th>
									</tr>
								</thead>
								<tbody>
									{unsupportedElements.map((element, index) => (
										<>
											<tr key={element.article.id || `article-${index}`}>
												<td
													rowSpan={element.elements.length}
													style={{ verticalAlign: "middle" }}
												>
													{renderArticleLink(element.article)}
												</td>
												<td>
													<p style={{ margin: "0" }}>{element.elements[0].name}</p>
												</td>
											</tr>

											{element.elements.slice(1).map((e, elemIndex) => (
												<tr
													// biome-ignore lint/suspicious/noArrayIndexKey: pre-existing key; the rows are a static report
													key={`${element.article.id || index}-${elemIndex}`}
													style={{ verticalAlign: "middle" }}
												>
													<td>
														<p style={{ margin: "0" }}>{e.name}</p>
													</td>
												</tr>
											))}
										</>
									))}
								</tbody>
							</table>
						</div>
					</div>
				</DialogBody>
				<DialogFooter className="flex gap-2 px-4 pb-4 lg:px-6 lg:pb-6" style={{ border: "unset" }}>
					<Button className="ml-auto" onClick={() => onOpenChange(false)} variant="outline">
						{t("cancel")}
					</Button>
					<Button onClick={onContinue} status="warning">
						{isLoading ? (
							<>
								<SpinnerLoader height={16} width={16} />
								{t("loading")}
							</>
						) : (
							t("continue")
						)}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
};

export default CommonUnsupportedElementsModal;
