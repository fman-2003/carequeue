import { ImageResponse } from "next/og";
import { MARK_COLORS, MarkGlyph } from "@/components/layout/Mark";

/**
 * Draws the CareQueue mark as a square PNG for the app icons
 * (app/icon.tsx, app/apple-icon.tsx). ImageResponse turns the JSX below
 * into an image; it supports inline styles only, not Tailwind classes.
 *
 * `rounded`: a rounded tile for browser tabs. Home screen icons stay
 * square, because iOS cuts its own corners and would show any see-through
 * corner as black.
 */
export function markIcon(size: number, { rounded }: { rounded: boolean }) {
  const glyph = Math.round(size * 0.6);
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: MARK_COLORS.background,
          borderRadius: rounded ? size * 0.25 : 0,
        }}
      >
        <MarkGlyph color={MARK_COLORS.ink} width={glyph} height={glyph} />
      </div>
    ),
    { width: size, height: size },
  );
}
