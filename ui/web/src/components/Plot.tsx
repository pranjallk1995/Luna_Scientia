import { useEffect, useRef, useState } from "react";

import type { Figure } from "../notebook";

const DEFAULT_HEIGHT = 450;

/**
 * A notebook's Plotly chart, to turn, zoom and play. Plotly is large, so it loads with the first chart, and a chart is
 * only drawn while near the screen: a browser keeps just a few 3D views alive at once.
 */
export function Plot({ figure, still, label }: { figure: Figure; still?: string; label: string }) {
  const frame = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);
  const height = typeof figure.layout.height === "number" ? figure.layout.height : DEFAULT_HEIGHT;

  useEffect(() => {
    const element = frame.current;
    if (!element) return;
    const watcher = new IntersectionObserver(([entry]) => setNear(entry.isIntersecting), { rootMargin: "300px 0px" });
    watcher.observe(element);
    return () => watcher.disconnect();
  }, [failed]);

  useEffect(() => {
    if (!near || failed || !frame.current) return;
    // Plotly gets an element of its own, so a chart still being drawn never meets the next one.
    const target = document.createElement("div");
    frame.current.append(target);
    let gone = false;
    let clear = () => {};
    void import("plotly.js-strict-dist-min")
      .then(async ({ default: Plotly }) => {
        if (gone) return;
        clear = () => Plotly.purge(target);
        // Plotly writes into what it draws; the notebook keeps its own copy.
        const { data, layout, frames } = structuredClone(figure);
        await Plotly.newPlot(target, {
          data, frames,
          layout: { ...layout, width: undefined, height, autosize: true },
          config: { responsive: true, displaylogo: false },
        });
      })
      .catch(() => { if (!gone) setFailed(true); });
    return () => {
      gone = true;
      clear();
      target.remove();
    };
  }, [near, failed, figure, height]);

  if (failed) {
    return still
      ? <img className="ls-nb-image" src={still} alt={label} loading="lazy" />
      : <p className="ls-nb-output ls-meta">This chart could not be drawn here.</p>;
  }
  return <div className="ls-nb-plot" ref={frame} role="figure" aria-label={label} style={{ height }} />;
}
