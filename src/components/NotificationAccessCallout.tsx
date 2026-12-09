import { Callout, CALLOUT_TONE } from "@/components/ui/callout";
import type { NotificationAccessState } from "@/hooks/useNotificationAccess";

type Props = {
  access: NotificationAccessState;
  /** What the person gets once allowed, said for each refusal. */
  notAsked: string;
  denied: string;
};

/**
 * Stands in for reminder options that cannot arrive, with the one way to allow
 * them; draws nothing once notifications are allowed or not yet read.
 */
export const NotificationAccessCallout = ({ access, notAsked, denied }: Props) =>
  access.blocked ? (
    <Callout
      tone={CALLOUT_TONE.INFO}
      live={false}
      body={access.notAsked ? notAsked : denied}
      action={access.action}
    />
  ) : null;
