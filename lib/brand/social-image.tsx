import { SITE_AUTHOR, SITE_AUTHOR_URL, SITE_NAME, SITE_TAGLINE, brand } from "./site";
import { ZeroDashMark } from "./mark";

const barHeights = [92, 148, 118, 176, 132, 164];

export function SocialShareImage() {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "56px 64px",
        background: `linear-gradient(145deg, ${brand.background} 0%, ${brand.panel} 48%, ${brand.background} 100%)`,
        color: brand.foreground,
        fontFamily: "ui-sans-serif, system-ui, sans-serif",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          position: "absolute",
          inset: 0,
          backgroundImage: `linear-gradient(${brand.grid} 1px, transparent 1px), linear-gradient(90deg, ${brand.grid} 1px, transparent 1px)`,
          backgroundSize: "32px 32px",
          opacity: 0.55,
          maskImage: "linear-gradient(90deg, transparent, black 18%, black 82%, transparent)",
        }}
      />
      <div
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <ZeroDashMark size={52} stroke={2.5} />
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, fontSize: 34, letterSpacing: "-0.04em" }}>
            <span style={{ fontWeight: 620 }}>Zero</span>
            <span style={{ color: brand.muted, fontWeight: 500 }}>Dash</span>
          </div>
        </div>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 14px",
            border: `1px solid ${brand.border}`,
            borderRadius: 999,
            background: "rgba(255,255,255,0.82)",
            color: brand.positive,
            fontSize: 13,
            fontFamily: "ui-monospace, monospace",
            textTransform: "uppercase",
            letterSpacing: "0.08em",
          }}
        >
          <span style={{ width: 7, height: 7, borderRadius: "50%", background: brand.positive }} />
          Generative UI
        </div>
      </div>
      <div style={{ position: "relative", zIndex: 1, display: "flex", gap: 36, alignItems: "flex-end" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 18, maxWidth: 560 }}>
          <MotionHeading />
          <div style={{ fontSize: 24, lineHeight: 1.45, color: brand.muted }}>{SITE_TAGLINE}</div>
          <div style={{ display: "flex", gap: 14, fontSize: 16, color: brand.muted, fontFamily: "ui-monospace, monospace" }}>
            <span>Natural language</span>
            <span style={{ color: brand.borderStrong }}>|</span>
            <span>Charts on demand</span>
            <span style={{ color: brand.borderStrong }}>|</span>
            <span>Data tables included</span>
          </div>
        </div>
        <DashboardPreview />
      </div>
      <div
        style={{
          position: "relative",
          zIndex: 1,
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          color: brand.muted,
          fontSize: 16,
        }}
      >
        <span>{SITE_NAME} · Jev · json-render</span>
        <span>
          {SITE_AUTHOR} · {SITE_AUTHOR_URL.replace(/^https:\/\//, "")}
        </span>
      </div>
    </div>
  );
}

function MotionHeading() {
  return (
    <div style={{ display: "flex", flexDirection: "column", fontSize: 58, lineHeight: 1.04, letterSpacing: "-0.05em", fontWeight: 600 }}>
      <span>Ask once.</span>
      <span style={{ display: "flex", flexWrap: "wrap" }}>
        <span style={{ color: brand.muted }}>See the</span>
        <span> dashboard.</span>
      </span>
    </div>
  );
}

function DashboardPreview() {
  return (
    <div
      style={{
        width: 430,
        height: 300,
        display: "flex",
        flexDirection: "column",
        border: `1px solid ${brand.border}`,
        borderRadius: 12,
        background: brand.panel,
        boxShadow: "0 22px 60px rgba(23,23,23,0.08)",
        overflow: "hidden",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "14px 16px",
          borderBottom: `1px solid ${brand.border}`,
          fontSize: 12,
          color: brand.muted,
        }}
      >
        <span style={{ fontWeight: 600, color: brand.foreground }}>Payroll distribution</span>
        <span style={{ fontFamily: "ui-monospace, monospace", fontSize: 10, textTransform: "uppercase", letterSpacing: "0.06em" }}>
          Generated view
        </span>
      </div>
      <div style={{ display: "flex", flex: 1, padding: 16, gap: 14 }}>
        <MotionBars />
        <div
          style={{
            flex: 1,
            display: "flex",
            flexDirection: "column",
            gap: 8,
            borderLeft: `1px solid ${brand.border}`,
            paddingLeft: 14,
          }}
        >
          {["Engineering", "Operations", "Sales", "Support", "Corporate"].map((label, index) => (
            <div
              key={label}
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: 11,
                color: index === 0 ? brand.foreground : brand.muted,
                fontWeight: index === 0 ? 600 : 500,
              }}
            >
              <span>{label}</span>
              <span style={{ fontFamily: "ui-monospace, monospace" }}>{["38%", "24%", "18%", "12%", "8%"][index]}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MotionBars() {
  const colors = [brand.foreground, brand.chart2, brand.chart3, brand.chartAccent, brand.positive, brand.chart2];
  return (
    <div style={{ width: 188, display: "flex", alignItems: "flex-end", gap: 10, height: "100%" }}>
      {barHeights.map((height, index) => (
        <div
          key={`bar-${index}`}
          style={{
            flex: 1,
            height,
            borderRadius: "4px 4px 2px 2px",
            background: colors[index % colors.length],
            opacity: index === 3 ? 1 : 0.88,
          }}
        />
      ))}
    </div>
  );
}