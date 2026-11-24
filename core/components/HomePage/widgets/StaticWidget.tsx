import type { CSSProperties } from "react";
import type { HomeWidget } from "../utils/homeLayoutTypes";
import WidgetContent from "./WidgetContent";
import { getWidgetLabel } from "./widgetRegistry";

interface StaticWidgetProps {
	item: HomeWidget;
	place: CSSProperties;
}

const StaticWidget = ({ item, place }: StaticWidgetProps) => {
	return (
		<article aria-label={getWidgetLabel(item)} data-widget-id={item.id} style={place}>
			<WidgetContent widget={item} />
		</article>
	);
};

export default StaticWidget;
