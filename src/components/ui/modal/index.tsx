import React, { use, useEffect, useEffectEvent } from "react";
import { styled, View, XStack, YStack, Dialog } from "tamagui";
import type { GetProps } from "tamagui";
import { BackHandler, ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { FOCUS_RING } from "@/components/ui/pressable";
import { RTLContext, useRTL } from "@/contexts/RTLContext";
import { sidePadding } from "@/utils/safeArea";

// --- Modal size context ---

type ModalSize = "xs" | "sm" | "md" | "lg" | "full";

const ModalSizeContext = React.createContext<ModalSize>("md");

// Names the dialog surface for screen readers; the surface sits inside the portal.
const ModalLabelContext = React.createContext<string | undefined>(undefined);

// --- Modal ---

type ModalProps = {
  isOpen?: boolean;
  onClose?: () => void;
  size?: ModalSize;
  accessibilityLabel?: string;
  children?: React.ReactNode;
};

const Modal: React.FC<ModalProps> = ({
  isOpen = false,
  onClose,
  size = "md",
  accessibilityLabel,
  children,
}) => {
  // Read here, above the portal, where the app's providers are still in scope.
  const rtl = useRTL();
  const insets = useSafeAreaInsets();

  // Back closes the dialog, not the screen it covers. The listener registers
  // once per opening, so a dialog opened above this one stays first.
  const close = useEffectEvent(() => onClose?.());
  useEffect(() => {
    if (!isOpen) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      close();
      return true;
    });
    return () => subscription.remove();
  }, [isOpen]);

  return (
    <Dialog
      modal
      open={isOpen}
      onOpenChange={(open: boolean) => {
        if (!open) onClose?.();
      }}>
      {isOpen && (
        // The portal's frame sits outside the root frame's direction and side padding.
        <Dialog.Portal direction={rtl.direction} {...sidePadding(insets, rtl.isRTL)}>
          {/* A portal renders outside this subtree, so contexts are re-provided inside
              it — otherwise ModalContent silently falls back to the defaults. */}
          <ModalSizeContext value={size}>
            <ModalLabelContext value={accessibilityLabel}>
              <RTLContext value={rtl}>{children}</RTLContext>
            </ModalLabelContext>
          </ModalSizeContext>
        </Dialog.Portal>
      )}
    </Dialog>
  );
};
Modal.displayName = "Modal";

// --- ModalBackdrop ---

const ModalBackdrop: React.FC = () => {
  return <Dialog.Overlay key="modal-overlay" backgroundColor="rgba(0,0,0,0.5)" />;
};
ModalBackdrop.displayName = "ModalBackdrop";

// --- ModalContent ---

const SIZE_MAX_WIDTH: Record<ModalSize, number | `${number}%`> = {
  xs: 320,
  sm: 384,
  md: 448,
  lg: 512,
  full: "95%",
};

type ModalContentProps = {
  children?: React.ReactNode;
};

const ModalContent: React.FC<ModalContentProps> = ({ children }) => {
  const size = use(ModalSizeContext);
  const accessibilityLabel = use(ModalLabelContext);

  return (
    <Dialog.Content
      key="modal-content"
      accessibilityLabel={accessibilityLabel}
      backgroundColor="$raised"
      borderRadius="$6"
      padding="$0"
      width="90%"
      maxWidth={SIZE_MAX_WIDTH[size]}>
      {children}
    </Dialog.Content>
  );
};
ModalContent.displayName = "ModalContent";

// --- ModalHeader ---

const ModalHeader = styled(XStack, {
  name: "ModalHeader",
  justifyContent: "space-between",
  alignItems: "center",
  paddingHorizontal: "$5",
  paddingTop: "$5",
  paddingBottom: "$3",
});

// --- ModalBody ---

type ModalBodyProps = {
  children?: React.ReactNode;
};

const ModalBody: React.FC<ModalBodyProps> = ({ children }) => {
  return (
    <ScrollView>
      <YStack paddingHorizontal="$5">{children}</YStack>
    </ScrollView>
  );
};
ModalBody.displayName = "ModalBody";

// --- ModalFooter ---

const ModalFooter = styled(YStack, {
  name: "ModalFooter",
  paddingHorizontal: "$5",
  paddingBottom: "$5",
  paddingTop: "$3",
  borderTopWidth: 1,
  borderColor: "$hairline",
});

// --- ModalCloseButton ---

type ModalCloseButtonProps = {
  children?: React.ReactNode;
  onPress?: () => void;
  style?: any;
};

const ModalCloseButton: React.FC<ModalCloseButtonProps> = ({ children, onPress, style }) => {
  const { t } = useTranslation();
  return (
    <Dialog.Close asChild>
      <View
        // A plain view is no stop for a screen reader until it is marked accessible.
        accessible
        role="button"
        // Dialog.Close hands its child an English aria-label, read before accessibilityLabel.
        aria-label={t("common.close")}
        position="absolute"
        top="$2"
        end={8}
        zIndex={10}
        minWidth="$target"
        minHeight="$target"
        alignItems="center"
        justifyContent="center"
        pressStyle={{ opacity: 0.7 }}
        focusStyle={FOCUS_RING}
        onPress={onPress}
        style={style}>
        {children}
      </View>
    </Dialog.Close>
  );
};
ModalCloseButton.displayName = "ModalCloseButton";

// --- Types ---

type ModalHeaderProps = GetProps<typeof ModalHeader>;
type ModalFooterProps = GetProps<typeof ModalFooter>;

export {
  Modal,
  ModalBackdrop,
  ModalContent,
  ModalHeader,
  ModalBody,
  ModalFooter,
  ModalCloseButton,
  SIZE_MAX_WIDTH,
};
export type {
  ModalProps,
  ModalContentProps,
  ModalHeaderProps,
  ModalBodyProps,
  ModalFooterProps,
  ModalCloseButtonProps,
  ModalSize,
};
