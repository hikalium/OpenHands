import { afterEach, describe, expect, it, vi, beforeEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useScrollToBottom } from "#/hooks/use-scroll-to-bottom";
import type { RefObject } from "react";

/**
 * Creates a mock scroll element with a trackable scrollTop setter.
 *
 * state.scrollTop can be set directly (bypassing the spy) to position
 * the element for onChatBodyScroll calls without polluting the spy.
 */
function createMockScrollElement(initialScrollHeight = 1000) {
  const state = {
    scrollTop: 0,
    scrollHeight: initialScrollHeight,
    clientHeight: 500,
  };

  const scrollTopSetter = vi.fn((value: number) => {
    state.scrollTop = value;
  });

  const element = {
    get scrollTop() {
      return state.scrollTop;
    },
    set scrollTop(value: number) {
      scrollTopSetter(value);
    },
    get scrollHeight() {
      return state.scrollHeight;
    },
    get clientHeight() {
      return state.clientHeight;
    },
  } as unknown as HTMLDivElement;

  return { element, scrollTopSetter, state };
}

describe("useScrollToBottom", () => {
  let mock: ReturnType<typeof createMockScrollElement>;
  let ref: RefObject<HTMLDivElement>;

  beforeEach(() => {
    mock = createMockScrollElement(1000);
    ref = { current: mock.element } as RefObject<HTMLDivElement>;
  });

  describe("no automatic scrolling on render", () => {
    it("does NOT scroll on initial render", () => {
      renderHook(() => useScrollToBottom(ref));

      expect(mock.scrollTopSetter).not.toHaveBeenCalled();
    });

    it("does NOT scroll when re-rendered (e.g., during resize)", () => {
      const { rerender } = renderHook(() => useScrollToBottom(ref));

      mock.state.scrollHeight = 1500;
      rerender();

      expect(mock.scrollTopSetter).not.toHaveBeenCalled();
    });
  });

  describe("scroll position tracking", () => {
    it("tracks hitBottom correctly via onChatBodyScroll", () => {
      const { result } = renderHook(() => useScrollToBottom(ref));

      // Position at bottom: scrollTop(480) + clientHeight(500) = 980 >= 1000 - 20
      mock.state.scrollTop = 480;
      act(() => {
        result.current.onChatBodyScroll(mock.element);
      });
      expect(result.current.hitBottom).toBe(true);

      // Position not at bottom: scrollTop(200) + clientHeight(500) = 700 < 980
      mock.state.scrollTop = 200;
      act(() => {
        result.current.onChatBodyScroll(mock.element);
      });
      expect(result.current.hitBottom).toBe(false);
    });

    it("disables autoScroll when user scrolls up", () => {
      const { result } = renderHook(() => useScrollToBottom(ref));

      // First scroll to establish prevScrollTopRef
      mock.state.scrollTop = 400;
      act(() => {
        result.current.onChatBodyScroll(mock.element);
      });

      // Scroll up (lower scrollTop than previous)
      mock.state.scrollTop = 200;
      act(() => {
        result.current.onChatBodyScroll(mock.element);
      });
      expect(result.current.autoScroll).toBe(false);
    });

    it("re-enables autoScroll when user reaches bottom", () => {
      const { result } = renderHook(() => useScrollToBottom(ref));

      // Scroll up to disable autoScroll
      mock.state.scrollTop = 400;
      act(() => {
        result.current.onChatBodyScroll(mock.element);
      });
      mock.state.scrollTop = 200;
      act(() => {
        result.current.onChatBodyScroll(mock.element);
      });
      expect(result.current.autoScroll).toBe(false);

      // Scroll to bottom
      mock.state.scrollTop = 500; // 500 + 500 = 1000 >= 980
      act(() => {
        result.current.onChatBodyScroll(mock.element);
      });
      expect(result.current.autoScroll).toBe(true);
    });
  });
  describe("following changes to transcript layout", () => {
    const content = document.createElement("div");
    let resize: () => void;
    let observe: ReturnType<typeof vi.fn>;
    let disconnect: ReturnType<typeof vi.fn>;

    beforeEach(() => {
      observe = vi.fn();
      disconnect = vi.fn();
      vi.stubGlobal(
        "ResizeObserver",
        class {
          observe = observe;
          disconnect = disconnect;

          constructor(callback: () => void) {
            resize = () => act(callback);
          }
        },
      );
      mock.state.scrollTop = 500;
    });

    afterEach(() => {
      vi.unstubAllGlobals();
    });

    it("follows text growing in an existing row and viewport changes, without a render", () => {
      const { unmount } = renderHook(() => useScrollToBottom(ref, content));
      expect(observe).toHaveBeenCalledWith(content);
      expect(observe).toHaveBeenCalledWith(ref.current);

      mock.state.scrollHeight = 1100;
      resize();
      expect(mock.state.scrollTop).toBe(600);

      mock.state.clientHeight = 400;
      resize();
      expect(mock.state.scrollTop).toBe(700);

      unmount();
      expect(disconnect).toHaveBeenCalledOnce();
    });

    it("follows streamed DOM writes before the next resize notification", async () => {
      renderHook(() => useScrollToBottom(ref, content));

      await act(async () => {
        mock.state.scrollHeight = 1250;
        content.append(document.createTextNode("streamed output"));
      });

      expect(mock.state.scrollTop).toBe(750);
    });

    it("stops before the scroll event arrives and resumes on return to the bottom", () => {
      const { result } = renderHook(() => useScrollToBottom(ref, content));
      resize();

      mock.state.scrollTop = 300;
      mock.state.scrollHeight = 1100;
      expect(result.current.isFollowingBottom()).toBe(false);
      resize();
      expect(mock.state.scrollTop).toBe(300);
      expect(result.current.hitBottom).toBe(false);

      mock.state.scrollHeight = 1200;
      resize();
      expect(mock.state.scrollTop).toBe(300);

      mock.state.scrollTop = 700;
      act(() => result.current.onChatBodyScroll(mock.element));
      expect(result.current.isFollowingBottom()).toBe(true);
      mock.state.scrollHeight = 1300;
      resize();
      expect(mock.state.scrollTop).toBe(800);
    });

    it("stays pinned when the browser clamps a shorter transcript", () => {
      renderHook(() => useScrollToBottom(ref, content));
      resize();

      mock.state.scrollHeight = 950;
      mock.state.scrollTop = 450;
      resize();
      mock.state.scrollHeight = 1050;
      resize();
      expect(mock.state.scrollTop).toBe(550);
    });

    it("does not pull the reader back if they scroll up before a queued follow runs", () => {
      let frame: FrameRequestCallback | undefined;
      vi.stubGlobal(
        "requestAnimationFrame",
        (callback: FrameRequestCallback) => {
          frame = callback;
          return 1;
        },
      );
      const { result } = renderHook(() => useScrollToBottom(ref, content));
      resize();
      result.current.scrollDomToBottomIfFollowing();

      act(() => {
        mock.state.scrollTop = 300;
        result.current.onChatBodyScroll(mock.element);
        mock.state.scrollHeight = 1100;
        frame?.(0);
      });
      expect(mock.state.scrollTop).toBe(300);
    });
  });
});
