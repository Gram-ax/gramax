// Mermaid writes `width="100%"` on the root <svg>, which leaves it no natural width: wherever the diagram is
// sized by its content, as a floated one is, the browser falls back to 300px. The viewBox holds the drawn width.
const withNaturalWidth = (svg: string): string => {
	const root = /^<svg\b[^>]*>/.exec(svg)?.[0];
	if (!root || !/\swidth="100%"/.test(root)) return svg;

	const viewBoxWidth = /\sviewBox="\s*[-\d.e]+[\s,]+[-\d.e]+[\s,]+([\d.e]+)/.exec(root)?.[1];
	if (!viewBoxWidth) return svg;

	return root.replace(/\swidth="100%"/, ` width="${viewBoxWidth}"`) + svg.slice(root.length);
};

export default withNaturalWidth;
