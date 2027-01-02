import { useMemo } from "react";
import { tradeMarkers, isIntraday } from "@gmb/core";
import PriceChart from "./PriceChart.jsx";
import { MetricsGrid, TradesTable } from "./Results.jsx";

// Chart, metrics and trades for a script that ran in the browser (result of runPine)
export default function PineChart({ candles, out }) {
  const chart = useMemo(() => {
    const markers = [...out.markers, ...(out.strategy ? tradeMarkers(out.strategy.trades) : [])];
    return out.overlay
      ? { overlays: out.lines, panes: [], markers }
      : { overlays: [], panes: out.lines.length ? [{ title: "Script", series: out.lines.map((l) => ({ ...l, type: "line" })) }] : [], markers };
  }, [out]);

  return (
    <div className="results">
      {out.warnings.length > 0 && <p className="note warn tiny">{out.warnings.slice(0, 3).map(String).join(" · ")}</p>}
      {out.strategy && <MetricsGrid m={out.strategy.metrics} />}
      <PriceChart candles={candles} overlays={chart.overlays} panes={chart.panes} markers={chart.markers} />
      {out.strategy && (<><h4>Trades</h4><TradesTable trades={out.strategy.trades} intraday={isIntraday(candles)} /></>)}
    </div>
  );
}
