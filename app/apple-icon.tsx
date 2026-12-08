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
        background: brand.background,
      }}
    >
      <ZeroDashMark size={92} stroke={3} />
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 6,
          fontSize: 28,
          letterSpacing: "-0.04em",
          color: brand.foreground,
          fontFamily: "ui-sans-serif, system-ui, sans-serif",
        }}
      >
        <span style={{ fontWeight: 620 }}>Zero</span>
        <span style={{ color: brand.muted }}>Dash</span>
      </div>
    </div>,
    size,
  );
}