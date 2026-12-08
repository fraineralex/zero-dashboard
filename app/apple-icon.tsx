import { ImageResponse } from "next/og";
import { ZeroDashMark } from "@/lib/brand/mark";
import { brand } from "@/lib/brand/site";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 14,
        background: brand.iconTile,
      }}
    >
      <ZeroDashMark size={92} stroke={3.2} color={brand.iconMark} />
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 6,
          fontSize: 28,
          letterSpacing: "-0.04em",
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
        }}
      >
        <span style={{ fontWeight: 620, color: brand.iconMark }}>Zero</span>
        <span style={{ color: "#b5b5b5" }}>Dash</span>
      </div>
    </div>,
    size,
  );
}