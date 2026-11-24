import t from "@ext/localization/locale/translate";
import type { ContentWidgetLayoutItem, ContentWidgetProps } from "@ext/workspace/WorkspaceConfig";
import { lazy, Suspense } from "react";
import WidgetPlaceholder from "../WidgetPlaceholder";
import type { WidgetEdit } from "../widgetEdit";
import { widgetCardStyles } from "../widgetStyles";

const WidgetContentEditor = lazy(() => import("./WidgetContentEditor"));
// Without a document there is nothing to edit: typing into an empty editor would overwrite the unreadable file.
const ContentCard = ({ widget, edit }: { widget: ContentWidgetLayoutItem; edit?: WidgetEdit<ContentWidgetProps> }) => (
	<div className={`${widgetCardStyles()} flex-col`} data-widget-card="content">
		{widget.props.document ? (
			<Suspense fallback={null}>
				<WidgetContentEditor edit={edit} widget={widget} />
			</Suspense>
		) : (
			<WidgetPlaceholder compact={widget.h === 1} icon="triangle-alert">
				<span className="text-status-error">{t("widget-content-unreadable")}</span>
			</WidgetPlaceholder>
		)}
	</div>
);
export default ContentCard;
