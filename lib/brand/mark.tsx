import type { CSSProperties } from "react";
import { brand } from "./site";

type MarkProps = {
  size: number;
  stroke?: number;
  color?: string;
};

export function ZeroDashMark({ size, stroke = 1.5, color = brand.foreground }: MarkProps) {
  const lineWidth = Math.max(1, stroke);
  const lineHeight = size * 1.12;
  const lineStyle = (rotation: number): CSSProperties => ({
    position: "absolute",
    left: "50%",
    top: "50%",
    width: lineWidth,
    height: lineHeight,
    marginLeft: -lineWidth / 2,
    marginTop: -lineHeight / 2,
    background: color,
    transform: `rotate(${rotation}deg)`,
  });

  return (
    <div
      style={{
        position: "relative",
        width: size,
        height: size,
        borderRadius: "50%",
        border: `${lineWidth}px solid ${color}`,
        boxSizing: "border-box",
        overflow: "hidden",
        display: "flex",
      }}
    >
      <div style={lineStyle(45)} />
      <div style={lineStyle(-45)} />
    </div>
  );
}