import type Theme from "@ext/Theme/Theme";

// Without allow-same-origin the document gets an opaque origin, so user scripts cannot reach Gramax.
export const HTML_SANDBOX = "allow-scripts allow-popups allow-top-navigation-by-user-activation";

const reportHeightScript = (iframeId: string) => `
  let lastHeight = -1;
  const post = () => {
    const h = Math.ceil(document.documentElement.getBoundingClientRect().height);
    if (h === lastHeight) return;
    lastHeight = h;
    parent.postMessage({ type: "embed:height", h, iframeId: "${iframeId}" }, "*");
  };
  const observer = new ResizeObserver(post);
  observer.observe(document.documentElement);
  if (document.body) observer.observe(document.body);
  addEventListener("load", post);`;

/** `reportHeightAs` — the iframe id the document posts its content height under. */
export const sandboxedHtmlDocument = (
	userHtml: string,
	theme: Theme | undefined,
	reportHeightAs?: string,
	options: { allowExternalFrames?: boolean } = {},
) =>
	`<!doctype html><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy"
      content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:;${options.allowExternalFrames ? " frame-src https:;" : ""}">
<style>html,body{margin:0;padding:0;height:auto;}</style>
${userHtml}
<script>
  document.documentElement.dataset.theme = "${theme}";${reportHeightAs ? reportHeightScript(reportHeightAs) : ""}
</script>`;
