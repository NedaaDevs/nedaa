import { useLayoutEffect, useRef, type ReactNode } from "react";
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from "react-native";

/** Test ids for the page's parts. */
export const READER_PAGE_PART = {
  SCROLL: "reader-page-scroll",
  CONTENT: "reader-page-content",
} as const;

type ReaderPageProps = {
  /** What the page shows; a new value opens the page at its top. */
  shows: string;
  /** Called with the page's visible height at each layout. */
  onView?: (height: number) => void;
  /** Called with the content's own height at each layout. */
  onContent?: (height: number) => void;
  children: ReactNode;
};

/**
 * A reader's page: it scrolls past content taller than the screen. The content
 * keeps its own height, so a reader can measure what its text box leaves.
 */
export const ReaderPage = ({ shows, onView, onContent, children }: ReaderPageProps) => {
  const page = useRef<ScrollViewInstance>(null);
  const shown = useRef(shows);
  // Before the frame paints, so the next dhikr never opens scrolled.
  useLayoutEffect(() => {
    if (shown.current === shows) return;
    shown.current = shows;
    page.current?.scrollTo({ y: 0, animated: false });
  }, [shows]);

  return (
    <ScrollView
      ref={page}
      testID={READER_PAGE_PART.SCROLL}
      style={styles.page}
      showsVerticalScrollIndicator={false}
      onLayout={({ nativeEvent }) => onView?.(nativeEvent.layout.height)}>
      <View
        testID={READER_PAGE_PART.CONTENT}
        onLayout={({ nativeEvent }) => onContent?.(nativeEvent.layout.height)}>
        {children}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({ page: { flex: 1 } });
