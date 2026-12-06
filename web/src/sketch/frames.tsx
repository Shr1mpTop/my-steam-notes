import { useEffect, useRef, useState } from "react";
import rough from "roughjs";
import type { RoughSVG } from "roughjs/bin/svg";

/* ── rough.js hand-drawn frame: sketchy rectangle redrawn on resize ── */
export function RoughFrame({ seed }: { seed: number }) {
  const ref = useRef<SVGSVGElement>(null);
  const [size, setSize] = useState<[number, number]>([0, 0]);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // bail on no-op measurements so rough.js never redraws needlessly
    const measure = () =>
      setSize((prev) =>
        prev[0] === el.clientWidth && prev[1] === el.clientHeight ? prev : [el.clientWidth, el.clientHeight],
      );
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    const svg = ref.current;
    if (!svg || size[0] < 8 || size[1] < 8) return;
    svg.innerHTML = "";
    const rc = rough.svg(svg) as RoughSVG;
    // STROKE-ONLY frames — a rough fill here would paint a translucent white
    // sheet OVER the note's text (svg is positioned, text is static: svg wins)
    const node = rc.rectangle(1.5, 1.5, size[0] - 3, size[1] - 3, {
      roughness: 1.7,
      bowing: 2.4,
      stroke: "rgba(51,50,46,0.85)",
      strokeWidth: 1.35,
      seed,
    });
    const node2 = rc.rectangle(3.5, 3.5, size[0] - 8, size[1] - 8, {
      roughness: 2.4,
      bowing: 3,
      stroke: "rgba(51,50,46,0.28)",
      strokeWidth: 0.9,
      seed: seed + 7,
    });
    svg.appendChild(node);
    svg.appendChild(node2);
  }, [size, seed]);
  return <svg ref={ref} className="rough-frame" aria-hidden="true" />;
}

/* ── paperclip (lucide "paperclip" path, ISC license) ── */
export function Clip() {
  return (
    <span className="clip" aria-hidden="true">
      <svg width="26" height="34" viewBox="0 0 24 24" fill="none" stroke="#55524a" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        <path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48" />
      </svg>
    </span>
  );
}
