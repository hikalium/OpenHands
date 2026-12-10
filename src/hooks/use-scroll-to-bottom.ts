import {
  RefObject,
  useState,
  useCallback,
  useRef,
  useLayoutEffect,
} from "react";

/**
 * Distance from the bottom (px) still treated as "pinned to the bottom".
 *
 * Shared with the virtualized list's anchor correction: the two "am I pinned"
 * checks have to agree, or the anchor correction and autoscroll disagree about
 * the same frame.
 */
export const BOTTOM_THRESHOLD_PX = 20;

/**
 * @param content Optional natural-height content inside the scroll area.
 */
export function useScrollToBottom(
  scrollRef: RefObject<HTMLDivElement | null>,
  content?: HTMLDivElement | null,
) {
  const [autoScroll, setAutoScrollState] = useState(true);
  // Resize/scroll callbacks can both run before React commits the new state.
  const autoScrollRef = useRef(true);
  const setAutoScroll = useCallback((value: boolean) => {
    autoScrollRef.current = value;
    setAutoScrollState(value);
  }, []);

  // Track whether the user is currently at the bottom of the scroll area
  const [hitBottom, setHitBottom] = useState(true);

  // Store previous scroll position to detect scroll direction
  const prevScrollTopRef = useRef<number>(0);

  // Check if the scroll position is at the bottom
  const isAtBottom = useCallback((element: HTMLElement): boolean => {
    const bottomPosition = element.scrollTop + element.clientHeight;
    return bottomPosition >= element.scrollHeight - BOTTOM_THRESHOLD_PX;
  }, []);

  const movedUpFromBottom = useCallback(
    (dom: HTMLElement) =>
      dom.scrollTop < prevScrollTopRef.current - 1 && !isAtBottom(dom),
    [isAtBottom],
  );

  // A measured virtual row may queue a correction just before the reader
  // scrolls up. Check the live element, even before its scroll event arrives.
  const isFollowingBottom = useCallback(() => {
    const dom = scrollRef.current;
    return !!dom && autoScrollRef.current && !movedUpFromBottom(dom);
  }, [movedUpFromBottom, scrollRef]);

  // Handle scroll events
  const onChatBodyScroll = useCallback(
    (e: HTMLElement) => {
      const isCurrentlyAtBottom = isAtBottom(e);
      setHitBottom(isCurrentlyAtBottom);

      const currentScrollTop = e.scrollTop;
      if (isCurrentlyAtBottom) {
        setAutoScroll(true);
      } else if (currentScrollTop < prevScrollTopRef.current) {
        setAutoScroll(false);
      }
      prevScrollTopRef.current = currentScrollTop;
    },
    [isAtBottom, setAutoScroll],
  );

  const followLayout = useCallback(() => {
    const dom = scrollRef.current;
    if (!dom) return;
    if (autoScrollRef.current) {
      // The scroll event may not yet have been delivered when new content
      // lays out. A clamp caused by shrinking content is still at the end.
      if (movedUpFromBottom(dom)) {
        setAutoScroll(false);
      } else {
        const bottom = Math.max(0, dom.scrollHeight - dom.clientHeight);
        if (Math.abs(dom.scrollTop - bottom) > 1) dom.scrollTop = bottom;
      }
    }
    prevScrollTopRef.current = dom.scrollTop;
    setHitBottom(isAtBottom(dom));
  }, [isAtBottom, movedUpFromBottom, scrollRef, setAutoScroll]);

  // Explicit actions (jump to bottom and send) re-arm following.
  const scrollDomToBottom = useCallback(() => {
    const dom = scrollRef.current;
    if (dom) {
      requestAnimationFrame(() => {
        if (scrollRef.current !== dom) return;
        setAutoScroll(true);
        setHitBottom(true);
        dom.scrollTop = dom.scrollHeight;
        prevScrollTopRef.current = dom.scrollTop;
      });
    }
  }, [scrollRef, setAutoScroll]);

  const scrollDomToBottomIfFollowing = useCallback(() => {
    const dom = scrollRef.current;
    if (!dom || !autoScrollRef.current) return;
    requestAnimationFrame(() => {
      if (scrollRef.current === dom) followLayout();
    });
  }, [followLayout, scrollRef]);

  useLayoutEffect(() => {
    const dom = scrollRef.current;
    if (!dom || !content) return undefined;
    // Reasoning, tool output and completed markdown all change the layout
    // without necessarily appending an event or animating streamed words.
    const observer =
      typeof ResizeObserver === "undefined"
        ? null
        : new ResizeObserver(followLayout);
    observer?.observe(content);
    observer?.observe(dom);
    // Streaming markup can grow between frames, before ResizeObserver gets
    // its next delivery. Follow the committed text/child mutations before
    // that frame, but leave image loads and CSS-driven resizing to the size
    // observer. While reading back there is no need to measure mutations.
    const mutations =
      typeof MutationObserver === "undefined"
        ? null
        : new MutationObserver(() => {
            if (autoScrollRef.current) followLayout();
          });
    mutations?.observe(content, {
      childList: true,
      characterData: true,
      subtree: true,
    });
    return () => {
      mutations?.disconnect();
      observer?.disconnect();
    };
  }, [content, followLayout, scrollRef]);

  return {
    scrollRef,
    autoScroll,
    setAutoScroll,
    scrollDomToBottom,
    scrollDomToBottomIfFollowing,
    isFollowingBottom,
    hitBottom,
    setHitBottom,
    onChatBodyScroll,
  };
}
