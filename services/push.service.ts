import webpush from 'web-push';
import prisma from '../config/database';
import { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } from '../config/env';

webpush.setVapidDetails(
  'mailto:admin@paymentfollowup.com',
  VAPID_PUBLIC_KEY,
  VAPID_PRIVATE_KEY
);

export async function sendPushToUser(userId: number, payload: { title: string; body: string; tag?: string; link?: string }) {
  try {
    const subscriptions = await prisma.pushSubscription.findMany({ where: { userId } });
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          JSON.stringify(payload)
        );
      } catch (err: any) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          await prisma.pushSubscription.delete({ where: { id: sub.id } }).catch(() => {});
        }
      }
    }
  } catch (err) {
    console.error('Push send failed:', err);
  }
}

export async function sendPushToRole(roles: string[], payload: { title: string; body: string; tag?: string; link?: string }) {
  try {
    const users = await prisma.user.findMany({
      where: { role: { in: roles } },
      select: { id: true }
    });
    for (const user of users) {
      await sendPushToUser(user.id, payload);
    }
  } catch (err) {
    console.error('Push send to role failed:', err);
  }
}
