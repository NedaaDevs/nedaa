import {
  createContext,
  use,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";
import { Platform } from "react-native";
import { StatusBar } from "expo-status-bar";
import { NavigationContext } from "expo-router/react-navigation";

import { useBrightness } from "@/components/ui/theme-color";
import { BRIGHTNESS, type Brightness } from "@/constants/Palette";
import { PlatformType } from "@/enums/app";

/** Light content on the dark theme, dark content on the light one. */
const useThemeStatusBarStyle = (): Brightness =>
  useBrightness() === BRIGHTNESS.DARK ? BRIGHTNESS.LIGHT : BRIGHTNESS.DARK;

type Bar = { style: Brightness; hidden: boolean };
type Claim = { id: string; bar: Bar };
type Owner = { claim: (claim: Claim) => void; release: (id: string) => void };

const StatusBarOwnerContext = createContext<Owner | null>(null);

type BarOptions = {
  statusBarStyle: Brightness;
  statusBarHidden: boolean;
  statusBarAnimation: "fade";
};

type OwnerProps = {
  /** The navigation of one route of the root stack. */
  navigation: { setOptions: (options: BarOptions) => void };
  children: ReactNode;
};

// iOS reads the bar from a root route's options; tabs share one route. The
// owner lives with the route and writes the focused claim, else the theme's.
export const StatusBarOwner = ({ navigation, children }: OwnerProps) => {
  const themeStyle = useThemeStatusBarStyle();
  const [current, setCurrent] = useState<Claim | null>(null);
  const [owner] = useState<Owner>(() => ({
    claim: setCurrent,
    release: (id) => setCurrent((was) => (was?.id === id ? null : was)),
  }));

  useLayoutEffect(() => {
    if (Platform.OS !== PlatformType.IOS) return;
    navigation.setOptions({
      statusBarStyle: current?.bar.style ?? themeStyle,
      statusBarHidden: current?.bar.hidden ?? false,
      statusBarAnimation: "fade",
    });
  }, [navigation, current, themeStyle]);

  return <StatusBarOwnerContext value={owner}>{children}</StatusBarOwnerContext>;
};

type Props = {
  /** The colour of the bar's content; the theme's when left out. */
  style?: Brightness;
  hidden?: boolean;
};

// A focused screen claims its route's bar and gives it back on blur or
// unmount. <StatusBar> serves Android and a modal over the screen.
export const ScreenStatusBar = ({ style, hidden = false }: Props) => {
  const navigation = useContext(NavigationContext);
  const owner = use(StatusBarOwnerContext);
  const id = useId();
  const themeStyle = useThemeStatusBarStyle();
  const barStyle = style ?? themeStyle;

  useEffect(() => {
    if (!owner || !navigation) return;
    const claim = () => owner.claim({ id, bar: { style: barStyle, hidden } });
    const release = () => owner.release(id);
    if (navigation.isFocused()) claim();
    const offFocus = navigation.addListener("focus", claim);
    const offBlur = navigation.addListener("blur", release);
    return () => {
      offFocus();
      offBlur();
      release();
    };
  }, [owner, navigation, id, barStyle, hidden]);

  return <StatusBar animated hidden={hidden} style={barStyle} />;
};
