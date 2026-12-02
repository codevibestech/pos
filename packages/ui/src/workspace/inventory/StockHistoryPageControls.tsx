import { Button } from "../../components/Button.tsx";

export function StockHistoryPageControls({
  offset,
  nextOffset,
  onChange,
}: {
  offset: number;
  nextOffset: number | null | undefined;
  onChange: (offset: number) => void;
}) {
  return (
    <>
      <Button type="button" disabled={!offset} onClick={() => onChange(Math.max(0, offset - 50))}>
        Previous
      </Button>
      <Button
        type="button"
        disabled={nextOffset == null}
        onClick={() => {
          if (nextOffset != null) onChange(nextOffset);
        }}
      >
        Next
      </Button>
    </>
  );
}
