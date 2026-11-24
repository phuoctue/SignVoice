import { type RefObject, useEffect, useRef } from "react";

/** Closes an in-place popover on Escape, an outside press or focus leaving it. */
export function useDismiss(root: RefObject<HTMLElement | null>, open: boolean, close: (by: "escape" | "outside") => void) {
  const latest = useRef(close);
  latest.current = close;

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) latest.current("outside");
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      // A surrounding dialog stays open.
      event.stopPropagation();
      latest.current("escape");
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("focusin", outside);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("focusin", outside);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [root, open]);
}
