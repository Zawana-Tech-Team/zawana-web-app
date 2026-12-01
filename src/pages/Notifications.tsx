import { NotificationInbox } from '../components/NotificationInbox';
import { Page } from '../components/UI';

export function Notifications() {
  return <Page title="Notifications" eyebrow="Your activity"><NotificationInbox/></Page>;
}
