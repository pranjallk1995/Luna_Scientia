/** The part of Plotly the notebook viewer uses; the strict build runs under the page's content security policy. */
declare module "plotly.js-strict-dist-min" {
  type Figure = { data: unknown[]; layout: Record<string, unknown>; frames?: unknown[]; config?: Record<string, unknown> };
  const Plotly: {
    newPlot(target: HTMLElement, figure: Figure): Promise<unknown>;
    purge(target: HTMLElement): void;
  };
  export default Plotly;
}
