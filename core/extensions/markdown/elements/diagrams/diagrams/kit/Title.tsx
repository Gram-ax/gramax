import { TEXT_DY } from "./tokens";

interface TitleProps {
	x: number;
	y: number;
	text: string;
	/** The whole title when `text` is cut to fit, shown on hover. */
	fullText?: string;
}

const Title = ({ x, y, text, fullText = text }: TitleProps) => (
	<text className="gx-title" dy={TEXT_DY} x={x} y={y}>
		{fullText !== text && <title>{fullText}</title>}
		{text}
	</text>
);

export default Title;
