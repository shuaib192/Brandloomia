import { ImageResponse } from "next/og";

export const alt = "Brandloomia — Beautiful websites that run your business";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#0c0907",
          padding: 72,
          color: "#f6efe4",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div
            style={{
              width: 56,
              height: 56,
              borderRadius: 16,
              background: "linear-gradient(135deg,#d95a30,#e9993f)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 30,
              fontWeight: 700,
            }}
          >
            B
          </div>
          <span style={{ fontSize: 30, fontWeight: 600 }}>Brandloomia</span>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div
            style={{
              fontSize: 72,
              fontWeight: 700,
              letterSpacing: -2,
              lineHeight: 1.05,
              maxWidth: 940,
            }}
          >
            Beautiful websites that run your business.
          </div>
          <div style={{ fontSize: 30, color: "#b9ab99", maxWidth: 840 }}>
            Website, shop, bookings, courses and cards — live in minutes on your own
            domain.
          </div>
        </div>

        <div style={{ display: "flex", gap: 12, fontSize: 22, color: "#b9ab99" }}>
          {["No code", "Built for Africa", "Live in minutes"].map((label) => (
            <span
              key={label}
              style={{
                border: "1px solid #3a2e25",
                borderRadius: 999,
                padding: "8px 18px",
              }}
            >
              {label}
            </span>
          ))}
        </div>
      </div>
    ),
    { ...size },
  );
}
