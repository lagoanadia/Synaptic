// The Quiz screens load on their own colour, not the dark game board.
export default function Loading() {
  return (
    <div className="grid min-h-full w-full flex-1 place-items-center">
      <span aria-hidden className="size-8 animate-spin rounded-full border-[3px] border-[#6c4cf5]/25 border-t-[#6c4cf5]" />
    </div>
  );
}
