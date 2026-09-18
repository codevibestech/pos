import { MonitorSmartphone } from "lucide-react";

const QR_MODULES = 25;

const steps = [
  "Open app on your phone (log in if you haven't already)",
  "Tap the screen icon on the top right of your dashboard",
  "Scan the QR code below using the scanner that opens on your app",
];

// ponytail: QR-shaped stand-in, deliberately not scannable. Swap for a real encoder
// once the backend issues login tokens.
function buildQrPattern(): boolean[][] {
  const finders: [number, number][] = [
    [0, 0],
    [0, QR_MODULES - 7],
    [QR_MODULES - 7, 0],
  ];

  return Array.from({ length: QR_MODULES }, (_, row) =>
    Array.from({ length: QR_MODULES }, (_, col) => {
      const finder = finders.find(([r0, c0]) => row >= r0 && row < r0 + 7 && col >= c0 && col < c0 + 7);
      if (finder) {
        const r = row - finder[0];
        const c = col - finder[1];
        return r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4);
      }
      // Keep a quiet margin around each finder so the shape still reads as a QR.
      if (finders.some(([r0, c0]) => row >= r0 - 1 && row < r0 + 8 && col >= c0 - 1 && col < c0 + 8)) return false;
      return (row * 31 + col * 17 + ((row * col) % 7)) % 3 === 0;
    }),
  );
}

const qrPattern = buildQrPattern();

export function QrLoginPanel() {
  return (
    <>
      <ol className="space-y-2 text-[13px]">
        {steps.map((text, index) => (
          <li key={text} className="flex gap-2.5">
            <span className="grid size-5 shrink-0 place-items-center rounded-full bg-primary-tint text-[11px] font-semibold text-primary-deep">
              {index + 1}
            </span>
            <span className="flex items-center gap-1.5">
              {index === 1 && <MonitorSmartphone className="inline size-4 shrink-0 text-ink" />}
              {text}
            </span>
          </li>
        ))}
      </ol>

      <div className="flex justify-center">
        <div className="rounded-xl border border-border p-3">
          {/* Scales with viewport height so the step never needs scrolling on a short window. */}
          <svg
            viewBox={`0 0 ${QR_MODULES} ${QR_MODULES}`}
            className="size-[min(10rem,26dvh)] text-ink"
            role="img"
            aria-label="Demo QR code — not scannable yet"
            shapeRendering="crispEdges"
          >
            {qrPattern.map((line, row) =>
              line.map((filled, col) =>
                filled ? <rect key={`${row}-${col}`} x={col} y={row} width="1" height="1" fill="currentColor" /> : null,
              ),
            )}
          </svg>
          <p className="mt-1.5 text-center text-[11px] text-ink-faint">Demo placeholder</p>
        </div>
      </div>
    </>
  );
}
