import { act, fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";

import { READER_PAGE_PART } from "@/components/athkar/session/ReaderPage";
import type { ReaderRoom } from "@/components/athkar/session/readerRoom";
import { EDGE_FADE_PART } from "@/components/ui/edge-fade-scroll";

const layout = (height: number) => ({ nativeEvent: { layout: { height } } });

/** Lays out a reader's page, content and text box at the given heights. */
export const measureReaderRoom = async (
  { view, content, text }: Partial<ReaderRoom>,
  textTestID: string
) => {
  await act(async () => {
    if (view !== undefined)
      fireEvent(screen.getByTestId(READER_PAGE_PART.SCROLL), "layout", layout(view));
    if (content !== undefined) {
      fireEvent(screen.getByTestId(READER_PAGE_PART.CONTENT), "layout", layout(content));
    }
    if (text !== undefined) fireEvent(screen.getByTestId(textTestID), "layout", layout(text));
  });
};

/** The dhikr text box's style, as the fade's mask carries it. */
export const dhikrTextBox = () =>
  StyleSheet.flatten(screen.getByTestId(EDGE_FADE_PART.MASK).props.style);
