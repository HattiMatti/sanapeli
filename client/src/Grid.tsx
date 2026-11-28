import { useRef, useState, type PointerEvent } from "react";
import { BOARD_SIZE, MIN_WORD_LENGTH, isAdjacent, type Board } from "../../shared/rules.ts";

/** Fraction of a cell's width, measured from its centre, that counts as touching it mid-swipe. */
const HIT_RADIUS = 0.42;

interface GridProps {
  board: Board;
  disabled?: boolean;
  flash?: "ok" | "bad" | "dup" | null;
  flashKey?: number;
  onPathChange?: (path: number[]) => void;
  onSubmit?: (path: number[]) => void;
}

export function Grid({ board, disabled = false, flash = null, flashKey, onPathChange, onSubmit }: GridProps) {
  const gridRef = useRef<HTMLDivElement>(null);
  const pathRef = useRef<number[]>([]);
  const pointerRef = useRef<{ id: number; x: number; y: number } | null>(null);
  const [path, setPath] = useState<number[]>([]);

  function updatePath(next: number[]) {
    pathRef.current = next;
    setPath(next);
    onPathChange?.(next);
  }

  function cellAt(x: number, y: number, radius: number): number | null {
    const rect = gridRef.current!.getBoundingClientRect();
    const size = rect.width / BOARD_SIZE;
    const col = Math.floor((x - rect.left) / size);
    const row = Math.floor((y - rect.top) / size);
    if (col < 0 || row < 0 || col >= BOARD_SIZE || row >= BOARD_SIZE) return null;
    const dx = x - (rect.left + (col + 0.5) * size);
    const dy = y - (rect.top + (row + 0.5) * size);
    return Math.hypot(dx, dy) <= radius * size ? row * BOARD_SIZE + col : null;
  }

  function touch(cell: number | null) {
    if (cell === null) return;
    const current = pathRef.current;
    const last = current[current.length - 1];
    if (cell === last) return;
    if (current.length === 0) return updatePath([cell]);
    if (cell === current[current.length - 2]) return updatePath(current.slice(0, -1));
    if (!current.includes(cell) && isAdjacent(last, cell)) updatePath([...current, cell]);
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
    const size = gridRef.current!.getBoundingClientRect().width / BOARD_SIZE;
    const distance = Math.hypot(event.clientX - pointer.x, event.clientY - pointer.y);
    const steps = Math.max(1, Math.ceil(distance / (size / 8)));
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

  const center = (cell: number) => `${(cell % BOARD_SIZE) + 0.5},${Math.floor(cell / BOARD_SIZE) + 0.5}`;

  return (
    <div className="grid-frame">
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
          <div key={cell} className={`cell ${path.includes(cell) ? "selected" : ""} ${path[path.length - 1] === cell ? "head" : ""}`}>
            {letter.toUpperCase()}
          </div>
        ))}
        {path.length > 1 && (
          <svg className="trail" viewBox={`0 0 ${BOARD_SIZE} ${BOARD_SIZE}`} aria-hidden>
            <polyline points={path.map(center).join(" ")} />
          </svg>
        )}
      </div>
    </div>
  );
}
