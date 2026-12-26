import { useEffect, useMemo, useRef, useState } from "react";
import { findNodeHandle, type View } from "react-native";

// Every card's LEFT/RIGHT points explicitly at its neighbour in its own row (first card: the given left
// target, e.g. the sidebar; last card: itself) - nothing is left to Android's geometric guess, which
// from a scrolled row could land in another row. Gives each card's ref and, once mounted, its handle.
export function useRowHandles(items: unknown[], cardRef?: (index: number, node: View | null) => void) {
  const nodes = useRef<Array<View | null>>([]);
  const [handles, setHandles] = useState<Array<number | undefined>>([]);
  const cardRefRef = useRef(cardRef);
  cardRefRef.current = cardRef;
  const refFns = useMemo(
    () =>
      items.map((_, i) => (node: View | null) => {
        nodes.current[i] = node;
        cardRefRef.current?.(i, node);
      }),
    [items]
  );
  useEffect(() => {
    const t = setTimeout(() => setHandles(items.map((_, i) => (nodes.current[i] ? findNodeHandle(nodes.current[i]) ?? undefined : undefined))), 0);
    return () => clearTimeout(t);
  }, [items]);
  return { handles, refFns };
}
