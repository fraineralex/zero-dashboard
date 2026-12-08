import { ImageResponse } from "next/og";
import { ZeroDashMark } from "@/lib/brand/mark";
import { brand } from "@/lib/brand/site";

export const size = { width: 32, height: 32 };
export const contentType = "image/png";

export default function Icon() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background: brand.iconTile,
        borderRadius: 7,
      }}
    >
      <ZeroDashMark size={20} stroke={1.5} color={brand.iconMark} />
    </div>,
    size,
  );
}