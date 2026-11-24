import ReactDOMServer from "react-dom/server";
import createMeasureText from "../../kit/measureText";
import type { SequenceModel } from "./getSequenceModel";
import layoutSequence from "./layoutSequence";
import SequenceSvg from "./SequenceSvg";

const renderSequenceSvg = (model: SequenceModel, id: string) =>
	ReactDOMServer.renderToStaticMarkup(<SequenceSvg id={id} layout={layoutSequence(model, createMeasureText())} />);

export default renderSequenceSvg;
