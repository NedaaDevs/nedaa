import { useState } from "react";
import type { LayoutChangeEvent } from "react-native";

import { dhikrTextCap, type ReaderRoom } from "@/components/athkar/session/readerRoom";

const UNMEASURED: ReaderRoom = { view: 0, content: 0, text: 0 };

/** A reader page's heights as laid out, and the dhikr text box's height from them. */
export const useReaderRoom = (floor: number) => {
  const [room, setRoom] = useState(UNMEASURED);
  const measured = (key: keyof ReaderRoom) => (height: number) =>
    setRoom((last) => (last[key] === height ? last : { ...last, [key]: height }));
  return {
    cap: dhikrTextCap(room, floor),
    onView: measured("view"),
    onContent: measured("content"),
    onText: ({ nativeEvent }: LayoutChangeEvent) => measured("text")(nativeEvent.layout.height),
  };
};
