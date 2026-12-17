import { useArticleWidthStyle } from "@components/Layouts/CatalogLayout/ArticleLayout/useArticleDimensions";
import ShadowBox from "@components/WidthWrapper/ShadowBox";
import StickyScrollbar from "@components/WidthWrapper/StickyScrollbar";
import useShowMainLangContentPreview from "@core-ui/hooks/useShowMainLangContentPreview";
import { cn } from "@core-ui/utils/cn";
import { VERTICAL_TOP_OFFSET } from "@ext/markdown/elements/table/edit/components/Helpers/consts";
import { CELL_MIN_WIDTH, PADDING_TOP_BOTTOM } from "@ext/markdown/elements/table/render/components/TableWrapper";
import {
	type ComponentProps,
	type CSSProperties,
	createContext,
	type ReactNode,
	type RefObject,
	useCallback,
	useContext,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

const WidthWrapperDisabledContext = createContext(false);

export const useIsWidthWrapperDisabled = () => useContext(WidthWrapperDisabledContext);

export const WidthWrapperDisabledProvider = ({ children }: { children: ReactNode }) => (
	<WidthWrapperDisabledContext.Provider value={true}>{children}</WidthWrapperDisabledContext.Provider>
);

export interface WidthWrapperProps {
	children: JSX.Element;
	additional?: JSX.Element;
	"data-wrapper"?: string;
	tableRef?: RefObject<HTMLTableElement>;
	disableWrapper?: boolean;
	shadowBoxLeftProps?: ComponentProps<typeof ShadowBox>;
}

const articleBleedClassName = cn(
	"[.article-layout_&]:ml-[calc((max(var(--article-content-wrapper-width)_+_3em,_100%)_-_100%)_/_-2_-_var(--article-free-left-space,_0px))]",
	"[.article-layout_&]:mr-[calc((max(var(--article-content-wrapper-width)_+_3em,_100%)_-_100%)_/_-2)]",
	"[.article-layout_&]:before:content-[''] [.article-layout_&]:before:shrink-[10000]",
);

const TABLE_START_PROPERTY = "--table-start";

// The bleed is a share of the article, which a spacer inside the bleed cannot express, so it is measured.
// Below zero there is no bleed to take up the table's own padding, and the table is pulled left instead.
const measureTableStart = (container: HTMLElement, tableWrapper: Element) => {
	const bleed = -parseFloat(getComputedStyle(container).marginLeft) || 0;
	const padding = parseFloat(getComputedStyle(tableWrapper).paddingLeft) || 0;
	return bleed - padding;
};

const WidthWrapper = (props: WidthWrapperProps) => {
	const articleWidthStyle = useArticleWidthStyle();
	const {
		children,
		"data-wrapper": dataWrapper,
		disableWrapper: disableWrapperProp,
		additional,
		shadowBoxLeftProps = {},
	} = props;
	const [rightWidth, setRightWidth] = useState(0);
	const [leftWidth, setLeftWidth] = useState(0);
	const [height, setHeight] = useState(0);
	const [overflowScrollWidth, setOverflowScrollWidth] = useState(0);
	const [tableStart, setTableStart] = useState<number>(null);

	const isShowMainLangContentPreview = useShowMainLangContentPreview();
	const isDisabledByContext = useIsWidthWrapperDisabled();
	const disableWrapper = disableWrapperProp || isDisabledByContext || isShowMainLangContentPreview;
	const isTable = Boolean(props.tableRef);

	const containerRef = useRef<HTMLDivElement>(null);
	const scrollContainerRef = useRef<HTMLDivElement>(null);
	const measureFrameRef = useRef<number | null>(null);

	const measure = useCallback(() => {
		const scroll = scrollContainerRef.current;

		if (scroll?.firstElementChild) {
			const containerRect = scroll.getBoundingClientRect();
			const childRect = scroll.firstElementChild.getBoundingClientRect();
			const height = scroll.clientHeight;

			const start =
				isTable && containerRef.current
					? measureTableStart(containerRef.current, scroll.firstElementChild)
					: null;

			setLeftWidth(containerRect.left - childRect.left);
			setRightWidth(childRect.right - containerRect.right);
			setHeight(height);
			setOverflowScrollWidth(scroll.scrollWidth > scroll.clientWidth ? scroll.scrollWidth : 0);
			setTableStart(start);
		}
	}, [isTable]);

	const scheduleMeasure = useCallback(() => {
		if (measureFrameRef.current !== null) return;
		measureFrameRef.current = requestAnimationFrame(() => {
			measureFrameRef.current = null;
			measure();
		});
	}, [measure]);

	useLayoutEffect(() => {
		const scroll = scrollContainerRef.current;
		if (!scroll) return;

		const observer = new ResizeObserver(scheduleMeasure);
		observer.observe(scroll);
		// The bleed follows the article, so a narrow table keeps its size while its start moves.
		if (containerRef.current) observer.observe(containerRef.current);
		if (scroll.firstElementChild) observer.observe(scroll.firstElementChild);
		window.addEventListener("resize", scheduleMeasure);
		// The first measurement cannot wait for a frame: a state set from a frame callback renders after
		// that frame is painted, so the table would first show up at the edge of the bleed and then jump.
		if (scroll.isConnected) measure();
		else scheduleMeasure();

		return () => {
			observer.disconnect();
			window.removeEventListener("resize", scheduleMeasure);
			if (measureFrameRef.current !== null) {
				cancelAnimationFrame(measureFrameRef.current);
				measureFrameRef.current = null;
			}
		};
	}, [measure, scheduleMeasure]);

	return (
		<div
			className={cn(
				"width-wrapper-container",
				"flex",
				// A table laid out by its content starts where the text does and grows into the bleed only when it has to.
				isTable ? "justify-start" : "justify-center",
				!disableWrapper && articleBleedClassName,
				!disableWrapper &&
					(isTable
						? "[.article-layout_&]:before:basis-[var(--table-start,_var(--article-free-left-space,_0px))]"
						: "[.article-layout_&]:before:basis-[var(--article-free-left-space,_0px)]"),
				"print:justify-start print:!mx-0 print:before:!hidden",
			)}
			ref={containerRef}
			style={
				tableStart === null
					? articleWidthStyle
					: ({
							...articleWidthStyle,
							[TABLE_START_PROPERTY]: `${Math.max(0, tableStart)}px`,
						} as CSSProperties)
			}
		>
			<div
				className={cn(
					"width-wrapper",
					"relative z-0",
					"max-w-[max(calc(var(--article-content-wrapper-width)+3em),100%)]",
					isTable && "pb-[calc(var(--padding-top-bottom)-var(--vertical-top-offset))]",
					disableWrapper && "w-full",
				)}
				data-left-shadow-visible={leftWidth > 0}
				data-wrapper={dataWrapper}
				style={
					{
						"--padding-top-bottom": PADDING_TOP_BOTTOM,
						"--vertical-top-offset": VERTICAL_TOP_OFFSET,
						"--cell-min-width": CELL_MIN_WIDTH,
						marginLeft: tableStart < 0 && !disableWrapper ? `${tableStart}px` : undefined,
					} as CSSProperties
				}
			>
				<div
					className={cn(
						"scrollableContent",
						"overflow-x-auto overflow-y-hidden relative",
						isTable && "[&>div[data-table-wrapper]]:pb-[var(--vertical-top-offset)]",
						"[scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
						overflowScrollWidth > 0 && "-mb-[var(--scroll-width)]",

						// ColGroup sets --table-width when every column has an explicit width
						"[&.scrollableContent_table]:w-[var(--table-width,auto)]",
						"[&.scrollableContent_table]:max-w-none",
						"[&_table_:is(tbody,tfoot)_th:not([data-col-fixed])]:min-w-[var(--cell-min-width)]",
						"[&_table_:is(tbody,tfoot)_td:not([data-col-fixed])]:min-w-[var(--cell-min-width)]",

						"print:[&.scrollableContent_table]:w-full",
						"print:[&.scrollableContent_table]:max-w-full",
						"print:[&_table_:is(tbody,tfoot)_th:not([data-col-fixed])]:min-w-0",
						"print:[&_table_:is(tbody,tfoot)_td:not([data-col-fixed])]:min-w-0",

						"print:[&_table]:w-auto",
						"print:[&_table_th]:page-break-inside-avoid",
						"print:[&_table_td]:page-break-inside-avoid",
						"print:[&_table_colgroup]:hidden",
					)}
					onScroll={scheduleMeasure}
					ref={scrollContainerRef}
				>
					{children}
				</div>
				{overflowScrollWidth > 0 && (
					<StickyScrollbar scrollRef={scrollContainerRef} scrollWidth={overflowScrollWidth} />
				)}
				{additional}
				<ShadowBox direction="left" height={height} width={leftWidth} {...shadowBoxLeftProps} />
				<ShadowBox direction="right" height={height} width={rightWidth} />
			</div>
		</div>
	);
};

export default WidthWrapper;
