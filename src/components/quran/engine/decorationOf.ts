import type { Hit, QvpPageViewHandle } from "@quran.ws/qvp-react-native";

/** The decoration a hit landed on; both native sides send -1 for none. */
export const decorationOf = async (api: QvpPageViewHandle, hit: Hit) => {
  if (hit.decoration < 0) return null;
  const decorations = await api.decorations();
  return decorations.find((d) => d.index === hit.decoration) ?? null;
};
