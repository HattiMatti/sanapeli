import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { MIN_WORD_LENGTH, boardSize, isAdjacent, type Board } from "../../shared/rules.ts";

/** Fraction of a cell's width, measured from its centre, that counts as touching it mid-swipe. */
const HIT_RADIUS = 0.42;

interface GridProps {
  board: Board;
  disabled?: boolean;
  flash?: "ok" | "bad" | "dup" | null;
  flashKey?: number;
  onPathChange?: (path: number[]) => void;
  onSubmit?: (path: number[]) => void;
  /** The golden tile of a party round. */
  golden?: number;
  /** A read-only path to highlight, for the results show. */
  trace?: number[];
  /** Letters flip in one by one over this many ms, for the start of a party round. */
  flipInMs?: number;
}

export function Grid({
  board,
  disabled = false,
  flash = null,
  flashKey,
  onPathChange,
  onSubmit,
  golden,
  trace,
  flipInMs,
}: GridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<number[]>([]);
  const pointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [path, setPath] = useState<number[]>([]);
  const size = boardSize(board);

  function updatePath(next: number[]) {
    pathRef.current = next;
    setPath(next);
    onPathChange?.(next);
  }

  function cellAt(x: number, y: number, radius: number): number | null {
    const rect = gridRef.current!.getBoundingClientRect();
    const cellSize = rect.width / size;
    const col = Math.floor((x - rect.left) / cellSize);
    const row = Math.floor((y - rect.top) / cellSize);
    if (col < 0 || row < 0 || col >= size || row >= size) return null;
    const dx = x - (rect.left + (col + 0.5) * cellSize);
    const dy = y - (rect.top + (row + 0.5) * cellSize);
    return Math.hypot(dx, dy) <= radius * cellSize ? row * size + col : null;
  }

  function touch(cell: number | null) {
    if (cell === null) return;
    const current = pathRef.current;
    const last = current[current.length - 1];
    if (cell === last) return;
    if (current.length === 0) return updatePath([cell]);
    if (cell === current[current.length - 2]) return updatePath(current.slice(0, -1));
    if (!current.includes(cell) && isAdjacent(last, cell, size)) updatePath([...current, cell]);
  }

  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (disabled || pointerRef.current) return;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {}
    pointerRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
    touch(cellAt(event.clientX, event.clientY, 0.5));
  }

  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    const pointer = pointerRef.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    const cellSize = gridRef.current!.getBoundingClientRect().width / size;
    const distance = Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
    const steps = Math.max(1, Math.ceil(distance / (cellSize / 8)));
    for (let step = 1; step <= steps; step++) {
      const t = step / steps;
      touch(cellAt(pointer.x + (event.clientX - pointer.x) * t, pointer.y + (event.clientY - pointer.y) * t, HIT_RADIUS));
    }
    pointer.x = event.clientX;
    pointer.y = event.clientY;
  }

  function finish(event: PointerEvent<HTMLDivElement>, submit: boolean) {
    if (pointerRef.current?.id !== event.pointerId) return;
    pointerRef.current = null;
    const finished = pathRef.current;
    updatePath([]);
    if (submit && !disabled && finished.length >= MIN_WORD_LENGTH) onSubmit?.(finished);
  }

  const center = (cell: number) => `${(cell % size) + 0.5},${Math.floor(cell / size) + 0.5}`;
  const shown = trace ?? path;
  const cellClass = (cell: number) =>
    ["cell", shown.includes(cell) && "selected", shown[shown.length - 1] === cell && "head", golden === cell && "golden", flipInMs && "flip"]
      .filter(Boolean)
      .join(" ");

  return (
    <div className="grid-frame" style={{ "--size": size } as CSSProperties}>
      {flash && <div className={`flash flash-${flash}`} key={flashKey} aria-hidden />}
      <div
        ref={gridRef}
        className={`grid ${disabled ? "disabled" : ""}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(event) => finish(event, true)}
        onPointerCancel={(event) => finish(event, false)}
        onContextMenu={(event) => event.preventDefault()}
      >
        {board.map((letter, cell) => (
          <div
            key={cell}
            className={cellClass(cell)}
            style={flipInMs ? { animationDelay: `${Math.round((((cell * 7) % board.length) / board.length) * flipInMs)}ms` } : undefined}
          >
            {letter.toUpperCase()}
          </div>
        ))}
        {shown.length > 1 && (
          <svg className="trail" viewBox={`0 0 ${size} ${size}`} aria-hidden>
            <polyline points={shown.map(center).join(" ")} />
          </svg>
        )}
      </div>
    </div>
  );
}
