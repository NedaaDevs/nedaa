import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Mail, MessageCircle, Send } from "lucide-react-native";
import { Linking } from "react-native";

import MailClientsList from "@/components/MailClientsList";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { Modal } from "@/components/ui/modal";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useHaptic } from "@/hooks/useHaptic";

const ContactUs = () => {
  const { t } = useTranslation();
  const hapticMedium = useHaptic(HAPTIC_FEEDBACK.MEDIUM);

  const [mailModalVisible, setMailModalVisible] = useState(false);

  const whatsappNumber = process.env.EXPO_PUBLIC_WHATSAPP_NUMBER;
  const telegramUsername = process.env.EXPO_PUBLIC_TELEGRAM_USERNAME;
  const whatsappLabel = t("settings.help.contact.whatsapp");
  const telegramLabel = t("settings.help.contact.telegram");

  const openChat = (url: string) => {
    hapticMedium();
    Linking.openURL(url);
  };

  const handleEmailContact = () => {
    hapticMedium();
    setMailModalVisible(true);
  };

  const closeMailModal = () => setMailModalVisible(false);

  return (
    <>
      <ListGroup>
        <ListRow
          variant={LIST_ROW_VARIANT.GROUPED}
          icon={Mail}
          tile
          title={t("settings.help.contact.email")}
          hint={t("a11y.help.emailHint")}
          onPress={handleEmailContact}
        />
        {whatsappNumber ? (
          <ListRow
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={MessageCircle}
            tile
            title={whatsappLabel}
            linkLabel={whatsappLabel}
            hint={t("a11y.help.whatsappHint")}
            onPress={() => openChat(`https://wa.me/${whatsappNumber}`)}
          />
        ) : null}
        {telegramUsername ? (
          <ListRow
            variant={LIST_ROW_VARIANT.GROUPED}
            icon={Send}
            tile
            title={telegramLabel}
            linkLabel={telegramLabel}
            hint={t("a11y.help.telegramHint")}
            onPress={() => openChat(`https://t.me/${telegramUsername}`)}
          />
        ) : null}
      </ListGroup>

      <Modal isOpen={mailModalVisible} onClose={closeMailModal}>
        <MailClientsList onClose={closeMailModal} />
      </Modal>
    </>
  );
};

export default ContactUs;
