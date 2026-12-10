// jest mock of @quran.ws/qvp-react-native: the view renders a plain View that
// records its props and reports a page load; the page API is jest.fn()s a
// suite sets with qvpApi.
import { forwardRef, useEffect, useImperativeHandle } from "react";
import { View } from "react-native";

export const qvpApi = {
  divisions: jest.fn(async () => [] as unknown[]),
  lines: jest.fn(async () => [] as unknown[]),
  wordBoundsView: jest.fn(async () => null as unknown),
  // Called with the page the view shows, so a suite can vary it per page.
  layoutLineSpacingToFill: jest.fn(async (_page?: number) => 1),
};

export const resetQvpApi = (): void => {
  qvpApi.divisions.mockReset().mockResolvedValue([]);
  qvpApi.lines.mockReset().mockResolvedValue([]);
  qvpApi.wordBoundsView.mockReset().mockResolvedValue(null);
  qvpApi.layoutLineSpacingToFill.mockReset().mockResolvedValue(1);
};

type MockViewProps = {
  pageUri?: string;
  onPageLoad?: (e: { page: number; width: number; height: number; loadMs: number }) => void;
} & Record<string, unknown>;

const pageOf = (uri?: string) => Number(/(\d{3})\.qvp$/.exec(uri ?? "")?.[1] ?? 0);

export const QvpPageView = forwardRef<unknown, MockViewProps>((props, ref) => {
  const onPageLoad = props.onPageLoad as MockViewProps["onPageLoad"];
  const pageUri = props.pageUri as string | undefined;
  useImperativeHandle(
    ref,
    () => ({
      tag: () => 1,
      ...qvpApi,
      layoutLineSpacingToFill: () => qvpApi.layoutLineSpacingToFill(pageOf(pageUri)),
    }),
    [pageUri]
  );
  useEffect(() => {
    onPageLoad?.({ page: pageOf(pageUri), width: 345, height: 550, loadMs: 1 });
  }, [onPageLoad, pageUri]);
  return <View testID="qvp-page-view" {...(props as object)} />;
});
QvpPageView.displayName = "QvpPageView";

export const useQvp = () => ({ ref: { current: null }, tag: () => 1, ...qvpApi });

export const QvpOrnaments = {
  load: jest.fn(async () => ({ id: 1, list: [], count: 0, free: jest.fn() })),
};

export const DIVISION = { JUZ: 0, HIZB: 1, NISF: 2, RUBU_AL_HIZB: 3 } as const;

export default QvpPageView;
