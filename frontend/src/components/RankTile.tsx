// Ranks are drawn as small character-suit tiles: 一 二 三 四 …
const TILE_NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九']

export function RankTile({ rank, muted }: { rank: number; muted?: boolean }) {
  return (
    <span
      className={`w-6 h-8 shrink-0 inline-flex items-center justify-center rounded-[4px] border border-tile-edge bg-tile font-tile text-sm font-medium shadow-[inset_0_-2px_0_var(--color-tile-edge)] ${
        muted ? 'text-[#a8a29e]' : rank === 1 ? 'text-[#c2410c]' : 'text-[#292524]'
      }`}
    >
      <span aria-hidden="true">{TILE_NUMERALS[rank - 1] ?? rank}</span>
      <span className="sr-only">{rank}</span>
    </span>
  )
}
