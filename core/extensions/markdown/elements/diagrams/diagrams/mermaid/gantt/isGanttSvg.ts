const GANTT_ROOT = /^<svg\b[^>]*\sdata-gantt=/;

const isGanttSvg = (svg: unknown): boolean => typeof svg === "string" && GANTT_ROOT.test(svg);

export default isGanttSvg;
