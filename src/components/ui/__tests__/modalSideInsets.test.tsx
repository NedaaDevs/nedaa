import { screen, userEvent } from "@testing-library/react-native";
import type { EdgeInsets } from "react-native-safe-area-context";

import {
  Modal,
  ModalBackdrop,
  ModalBody,
  ModalCloseButton,
  ModalContent,
  ModalFooter,
  ModalHeader,
  type ModalSize,
  SIZE_MAX_WIDTH,
} from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Text } from "@/components/ui/text";
import { ReminderTimeSheetBody } from "@/components/quran/sheets/ReminderTimeSheetBody";
import { AppDirection, AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { PHONE_APP_PAIRS, drawnSides, onPhone } from "@/test-helpers/nativeSurface";
import { type HostElement, styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { WINDOWS, WINDOW_ROWS } from "@/test-helpers/window";
import { type Span, YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
let mockInsets: EdgeInsets = NONE;
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));

// A system column at one side, such as a closed foldable's camera column.
const COLUMN = 80;
const SIDES = [
  { side: "left", insets: { ...NONE, left: COLUMN } },
  { side: "right", insets: { ...NONE, right: COLUMN } },
];
// The closed foldable, upright and turned.
const WIDTHS = WINDOW_ROWS.filter(({ name }) => name === "duoOuter").map(({ width }) => width);

const LABEL = "Sound";
const SECTION = "Custom";
const TITLE = "Add a sound";
const BODY = "Pick a file";
const ACTION = "Save";
const CLOSE = "×";
const CHOSEN = { label: "Beep", value: "beep" };
const OTHER = { label: "Athan", value: "athan" };

const t = i18n.t.bind(i18n);
const noop = () => {};

/** The host view that holds `element` directly. */
const holderOf = (element: HostElement): HostElement => {
  if (!element.parent) throw new Error("the view has no parent");
  return element.parent;
};

/** The modal's backdrop: the frame's child that fills it and holds nothing. */
const backdropOf = (frame: HostElement): HostElement => {
  const backdrop = frame.children.find(
    (child) => typeof child !== "string" && child.children.length === 0
  );
  if (!backdrop || typeof backdrop === "string") throw new Error("the modal has no backdrop");
  return backdrop;
};

const openSelect = async (app: AppDirection) => {
  await renderWithTheme(
    <Select
      accessibilityLabel={LABEL}
      selectedValue={CHOSEN.value}
      groups={[{ label: SECTION, items: [CHOSEN, OTHER] }]}
    />,
    { isRTL: app === AppDirection.RTL }
  );
  await userEvent.press(screen.getByRole("combobox"));
  const scrim = screen.getByRole("button", { name: t("a11y.dismiss") });
  return {
    frame: holderOf(scrim),
    scrim,
    parts: [
      screen.getByLabelText(LABEL),
      screen.getByText(SECTION),
      ...screen.getAllByRole("radio"),
    ],
  };
};

const openReminder = async (app: AppDirection) => {
  await renderWithTheme(
    <ReminderTimeSheetBody title={TITLE} hour={5} minute={45} onConfirm={noop} onClose={noop} />,
    { isRTL: app === AppDirection.RTL }
  );
  const card = holderOf(screen.getByText(TITLE));
  return {
    frame: holderOf(card),
    card,
    parts: [
      card,
      screen.getByText(TITLE),
      screen.getByRole("button", { name: t("common.confirm") }),
      screen.getByRole("button", { name: t("common.cancel") }),
    ],
  };
};

const openModal = async (app: AppDirection, size?: ModalSize) => {
  await renderWithTheme(
    <Modal isOpen size={size} accessibilityLabel={LABEL}>
      <ModalBackdrop />
      <ModalContent>
        <ModalCloseButton>
          <Text>{CLOSE}</Text>
        </ModalCloseButton>
        <ModalHeader>
          <Text>{TITLE}</Text>
        </ModalHeader>
        <ModalBody>
          <Text>{BODY}</Text>
        </ModalBody>
        <ModalFooter>
          <Button>
            <Button.Text>{ACTION}</Button.Text>
          </Button>
        </ModalFooter>
      </ModalContent>
    </Modal>,
    { isRTL: app === AppDirection.RTL }
  );
  const surface = screen.getByLabelText(LABEL);
  const frame = holderOf(surface);
  return {
    frame,
    surface,
    backdrop: backdropOf(frame),
    close: holderOf(screen.getByText(CLOSE)),
    parts: [
      surface,
      screen.getByText(TITLE),
      screen.getByText(BODY),
      holderOf(screen.getByText(CLOSE)),
      screen.getByRole("button", { name: ACTION }),
    ],
  };
};

const layOut = (frame: HostElement, width: number, phone: AppDirection) =>
  layOutHost(frame, { width, direction: phone, errata: YOGA_ERRATA.REACT_NATIVE });

const edgesOf = ({ left, width }: Span) => ({ left, right: left + width });

/** The window's edges with its side insets taken off. */
const roomIn = (width: number, { left, right }: EdgeInsets) => ({ left, right: width - right });

const expectInside = (span: Span, room: ReturnType<typeof roomIn>) => {
  const { left, right } = edgesOf(span);
  expect(left).toBeGreaterThanOrEqual(room.left);
  expect(right).toBeLessThanOrEqual(room.right);
};

/** A surface at 90% of `room`, under its size's cap, centred; edges on the pixel grid. */
const centredIn = (room: ReturnType<typeof roomIn>, size: ModalSize) => {
  const cap = SIZE_MAX_WIDTH[size];
  const space = room.right - room.left;
  const limit = typeof cap === "number" ? cap : (space * parseFloat(cap)) / 100;
  const width = Math.min(space * 0.9, limit);
  const left = (room.left + room.right - width) / 2;
  return { left: Math.round(left), right: Math.round(left + width) };
};

const SIZES = Object.keys(SIZE_MAX_WIDTH) as ModalSize[];

beforeAll(() => i18n.changeLanguage(AppLocale.EN));
afterEach(() => {
  mockInsets = NONE;
});

describe.each(PHONE_APP_PAIRS)("on a $phone phone in a $app app", ({ phone, app }) => {
  describe.each(SIDES)("beside a $side inset", ({ insets }) => {
    // Fabric swaps a physical side on a right-to-left phone, which Yoga never sees.
    it.each([
      ["select", openSelect],
      ["modal", openModal],
      ["reminder sheet", openReminder],
    ])("pads the %s's frame on that side", async (_name, open) => {
      mockInsets = insets;
      const { frame } = await open(app);

      const style = styleOf(frame);
      expect(drawnSides(onPhone(style, phone), style.direction ?? phone)).toMatchObject({
        paddingLeft: insets.left,
        paddingRight: insets.right,
      });
    });

    it.each(WIDTHS)("keeps every select row and title in the room of %d", async (width) => {
      mockInsets = insets;
      const { frame, scrim, parts } = await openSelect(app);
      const layout = await layOut(frame, width, phone);

      parts.forEach((part) => expectInside(layout.span(part), roomIn(width, insets)));
      expect(layout.span(scrim)).toEqual({ left: 0, width });
    });

    it.each(WIDTHS)("keeps the reminder sheet in the room of %d", async (width) => {
      mockInsets = insets;
      const { frame, card, parts } = await openReminder(app);
      const layout = await layOut(frame, width, phone);
      const room = roomIn(width, insets);

      parts.forEach((part) => expectInside(layout.span(part), room));
      expect(edgesOf(layout.span(card))).toEqual(room);
      // The frame is the scrim: its colour still covers the window.
      expect(layout.span(frame)).toEqual({ left: 0, width });
    });

    it.each(WIDTHS)("covers all of %d with the modal's backdrop", async (width) => {
      mockInsets = insets;
      const { frame, backdrop } = await openModal(app);
      const layout = await layOut(frame, width, phone);

      expect(layout.span(backdrop)).toEqual({ left: 0, width });
    });

    describe.each(SIZES)("a %s modal", (size) => {
      it.each(WIDTHS)("takes its 90% from the room of %d", async (width) => {
        mockInsets = insets;
        const { frame, surface, parts } = await openModal(app, size);
        const layout = await layOut(frame, width, phone);
        const room = roomIn(width, insets);

        parts.forEach((part) => expectInside(layout.span(part), room));
        expect(edgesOf(layout.span(surface))).toEqual(centredIn(room, size));
      });
    });
  });

  it("holds the modal's close button at the app's end corner", async () => {
    const { frame, surface, close } = await openModal(app);
    const layout = await layOut(frame, WINDOWS.duoOuter.width, phone);
    const card = edgesOf(layout.span(surface));
    const button = edgesOf(layout.span(close));

    const gaps = { left: button.left - card.left, right: card.right - button.right };
    const [end, start] =
      app === AppDirection.RTL ? [gaps.left, gaps.right] : [gaps.right, gaps.left];
    expect(end).toBeLessThan(start);
  });

  describe("with no side inset", () => {
    it.each(WIDTHS)("keeps the select edge to edge on %d", async (width) => {
      const { frame, parts } = await openSelect(app);
      const layout = await layOut(frame, width, phone);

      const [group] = parts;
      expect(layout.span(group)).toEqual({ left: 0, width });
    });

    it.each(WIDTHS)("keeps the reminder sheet edge to edge on %d", async (width) => {
      const { frame, card } = await openReminder(app);
      const layout = await layOut(frame, width, phone);

      expect(layout.span(card)).toEqual({ left: 0, width });
    });

    it.each(SIZES)("keeps a %s modal at 90% of the window", async (size) => {
      const { frame, surface } = await openModal(app, size);

      for (const width of WIDTHS) {
        const layout = await layOut(frame, width, phone);
        expect(edgesOf(layout.span(surface))).toEqual(centredIn(roomIn(width, NONE), size));
      }
    });
  });
});
