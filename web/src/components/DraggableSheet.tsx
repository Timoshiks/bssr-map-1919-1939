import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { clampSheetHeight, resolveSheetSnap, type SheetSnap } from '../state/sheetSnap';

interface DraggableSheetProps {
  ariaLabel: string;
  resetKey: string;
  onClose: () => void;
  header: ComponentChildren;
  children: ComponentChildren;
  footer?: ComponentChildren;
}

interface DragMetrics {
  pointerId: number;
  startY: number;
  startHeight: number;
  halfHeight: number;
  maxHeight: number;
  moved: boolean;
}

function isMobileMode(el: HTMLElement | null): boolean {
  if (typeof window === 'undefined') return false;
  return window.innerWidth < 768 || el?.closest('.is-mobile-preview') !== null;
}

function measureSheetBounds(el: HTMLElement): { halfHeight: number; maxHeight: number } {
  const shell = el.closest<HTMLElement>('.app-shell');
  const containerHeight = shell ? shell.clientHeight : window.innerHeight;
  const maxHeight = Math.max(320, containerHeight - 16);
  const halfHeight = Math.min(maxHeight, Math.max(360, Math.round(containerHeight * 0.74)));
  return { halfHeight, maxHeight };
}

export function DraggableSheet({
  ariaLabel,
  resetKey,
  onClose,
  header,
  children,
  footer,
}: DraggableSheetProps) {
  const sheetRef = useRef<HTMLElement>(null);
  const dragRef = useRef<DragMetrics | null>(null);
  const [snap, setSnap] = useState<SheetSnap>('half');
  const [dragHeight, setDragHeight] = useState<number | null>(null);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  useEffect(() => {
    setSnap('half');
    setDragHeight(null);
    setDragOffsetY(0);
    setIsDragging(false);
    dragRef.current = null;
  }, [resetKey]);

  function handlePointerDown(e: PointerEvent) {
    if (e.button !== 0) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button:not(.sheet-handle-btn), a, input')) return;

    const sheetEl = sheetRef.current;
    if (!sheetEl || !isMobileMode(sheetEl)) return;

    const { halfHeight, maxHeight } = measureSheetBounds(sheetEl);
    dragRef.current = {
      pointerId: e.pointerId,
      startY: e.clientY,
      startHeight: sheetEl.getBoundingClientRect().height,
      halfHeight,
      maxHeight,
      moved: false,
    };

    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer capture failures.
    }
    setIsDragging(true);
  }

  function handlePointerMove(e: PointerEvent) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const deltaY = e.clientY - drag.startY;
    if (Math.abs(deltaY) >= 5) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const desiredHeight = drag.startHeight - deltaY;
    if (desiredHeight >= drag.halfHeight) {
      setDragHeight(clampSheetHeight(desiredHeight, drag.halfHeight, drag.maxHeight));
      setDragOffsetY(0);
    } else {
      setDragHeight(drag.halfHeight);
      setDragOffsetY(Math.max(0, drag.halfHeight - desiredHeight));
    }
  }

  function finishDrag(e: PointerEvent) {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;
    dragRef.current = null;

    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if not captured.
    }

    const deltaY = e.clientY - drag.startY;
    setIsDragging(false);
    setDragHeight(null);
    setDragOffsetY(0);

    if (!drag.moved) return;

    const outcome = resolveSheetSnap(snap, deltaY, drag.halfHeight, drag.maxHeight);
    if (outcome === 'closed') {
      onClose();
    } else {
      setSnap(outcome);
    }
  }

  function handleToggleSnap() {
    setSnap((prev) => (prev === 'expanded' ? 'half' : 'expanded'));
  }

  const inlineStyle: Record<string, string> = {};
  if (dragHeight !== null) {
    inlineStyle.height = `${dragHeight}px`;
    inlineStyle.maxHeight = `${dragHeight}px`;
  }
  if (dragOffsetY > 0) {
    inlineStyle.transform = `translate3d(0, ${dragOffsetY}px, 0)`;
  }

  return (
    <section
      ref={sheetRef}
      class={`bottom-sheet ${snap === 'expanded' ? 'is-expanded' : ''} ${isDragging ? 'is-dragging' : ''}`}
      style={inlineStyle}
      role="region"
      aria-label={ariaLabel}
    >
      <div
        class="sheet-header"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        <button
          type="button"
          class="sheet-handle-btn"
          aria-label={snap === 'expanded' ? 'Свернуть карточку' : 'Развернуть карточку'}
          aria-expanded={snap === 'expanded'}
          onClick={handleToggleSnap}
        >
          <span class="sheet-handle" aria-hidden="true" />
        </button>
        {header}
      </div>

      <div class="sheet-scroll">{children}</div>

      {footer && <div class="sheet-actions">{footer}</div>}
    </section>
  );
}
