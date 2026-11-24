const SEQUENCE_ROOT = /^<svg\b[^>]*\sdata-gx-diagram="sequence"/;

const isSequenceSvg = (svg: unknown): boolean => typeof svg === "string" && SEQUENCE_ROOT.test(svg);

export default isSequenceSvg;
