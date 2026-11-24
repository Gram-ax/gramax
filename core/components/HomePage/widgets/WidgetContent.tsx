import t from "@ext/localization/locale/translate";
import type { ContentWidgetProps, HtmlWidgetProps, WidgetLayoutItem } from "@ext/workspace/WorkspaceConfig";
import { Button } from "@ui-kit/Button";
import { useMemo } from "react";
import ContentCard from "./content/ContentCard";
import HtmlCard from "./html/HtmlCard";
import { useCloudWidget } from "./useCloudWidget";
import WidgetPlaceholder from "./WidgetPlaceholder";
import type { WidgetContentEdit } from "./widgetEdit";

interface WidgetContentProps {
	widget: WidgetLayoutItem;
	/** Only in edit mode. */
	edit?: WidgetContentEdit;
}

const WidgetBody = ({ widget, edit }: WidgetContentProps) => {
	const contentEdit = useMemo(
		() =>
			edit && {
				...edit,
				update: (props: Partial<ContentWidgetProps>) => edit.update({ widget: "content", props }),
			},
		[edit],
	);
	const htmlEdit = useMemo(
		() => edit && { ...edit, update: (props: Partial<HtmlWidgetProps>) => edit.update({ widget: "html", props }) },
		[edit],
	);
	switch (widget.widget) {
		case "content":
			return <ContentCard edit={contentEdit} widget={widget} />;
		case "html":
			return <HtmlCard edit={htmlEdit} widget={widget} />;
	}
};

const CloudWidgetContent = (props: WidgetContentProps) => {
	const { widget } = props;
	const cloud = useCloudWidget(widget);
	if (cloud.loading || cloud.failed)
		return (
			<WidgetPlaceholder compact={widget.h === 1} icon={cloud.loading ? "loader-circle" : "triangle-alert"}>
				<span>
					{t(
						cloud.loading
							? "widget-loading"
							: widget.widget === "html"
								? "widget-html-unreadable"
								: "widget-content-unreadable",
					)}
				</span>
				{cloud.failed && (
					<Button onClick={cloud.retry} variant="text">
						{t("widget-load-retry")}
					</Button>
				)}
			</WidgetPlaceholder>
		);

	return <WidgetBody {...props} />;
};

const WidgetContent = (props: WidgetContentProps) =>
	props.widget.hash ? <CloudWidgetContent {...props} /> : <WidgetBody {...props} />;
export default WidgetContent;
