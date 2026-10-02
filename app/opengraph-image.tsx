import { ImageResponse } from "next/og";

export const alt = "Zero Dash. Un dashboard sin dashboard. Empieza con una pregunta.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function Image() {
  return new ImageResponse(
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#101312", padding: "66px 78px", color: "#f5f7f5", fontFamily: "sans-serif" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 16, fontSize: 30 }}><span style={{ width: 28, height: 28, borderRadius: "50%", border: "2px solid #84d6bd", display: "flex" }} />Zero Dash</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}><div style={{ display: "flex", fontSize: 76, fontWeight: 700, letterSpacing: "-4px", lineHeight: 1.05 }}>Un dashboard<br />sin dashboard.</div><div style={{ fontSize: 29, color: "#a6b5ae", display: "flex" }}>Empieza con una pregunta. El lienzo toma forma contigo.</div></div>
      <div style={{ display: "flex", gap: 26, color: "#84d6bd", fontSize: 21 }}><span>Texto o voz</span><span>Gráficos al instante</span><span>Tu empresa, a tu manera</span></div>
    </div>,
    size,
  );
}
