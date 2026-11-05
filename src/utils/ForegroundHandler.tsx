import messaging, { FirebaseMessagingTypes } from '@react-native-firebase/messaging';
import notifee, { AndroidImportance, AndroidStyle, EventType } from '@notifee/react-native';
import { useEffect } from 'react'
import { Platform } from 'react-native';
import PushNotification from "react-native-push-notification";
import { emitNotificationReceived } from './notificationServices';
import { openFromNotification } from './notificationNavigation';

const CHANNEL_ID = 'fcm_fallback_notification_channel';

// Android only: shows a push that arrived while the app is open (with its image, like the Duke app).
// On Android today react-native-push-notification's service receives FCM messages and shows them itself,
// so this runs only if @react-native-firebase/messaging receives the message instead.
// iOS is not handled here because AppDelegate's willPresentNotification already shows the banner.
export const displayForegroundNotification = async (message: FirebaseMessagingTypes.RemoteMessage) => {
  const title = message.notification?.title || String(message.data?.title || 'Gajra Gro+');
  const body = message.notification?.body || String(message.data?.body || '');
  const image = message.notification?.android?.imageUrl || (message.data?.image ? String(message.data.image) : undefined);
  const channelId = await notifee.createChannel({ id: CHANNEL_ID, name: 'My channel', importance: AndroidImportance.HIGH });
  await notifee.displayNotification({
    title,
    body,
    data: message.data,
    ios: image ? { attachments: [{ url: image }] } : undefined,
    android: {
      channelId,
      importance: AndroidImportance.HIGH,
      style: image ? { type: AndroidStyle.BIGPICTURE, picture: image } : { type: AndroidStyle.BIGTEXT, text: body },
      pressAction: { id: 'default' },
    },
  });
};

export const ForegroundHandler = () => {
  useEffect(() => {
    PushNotification.createChannel(
      {
        channelId: CHANNEL_ID, // (required)
        channelName: 'My channel', // (required)
        channelDescription: 'A channel to categorise your notifications', // (optional) default: undefined.
        soundName: 'default', // (optional) See `soundName` parameter of `localNotification` function
        importance: 4, // (optional) default: 4. Int value of the Android notification importance
        vibrate: true, // (optional) default: true. Creates the default vibration patten if true.
      },
      created => console.log(`createChannel returned '${created}'`),
    );

    PushNotification?.configure({
      // (optional) Called when Token is generated (iOS and Android)
      onRegister: function (token) {
        console.log("TOKEN:", token);
      },

      // (required) Called when a remote is received or opened, or local notification is opened
      onNotification: function (notification) {
        console.log("NOTIFICATION:", notification);
        if (notification?.userInteraction) {
          openFromNotification(notification?.data);
        } else {
          // Received while the app is open: refresh the bell badge / Notifications list.
          emitNotificationReceived();
        }
      },

      // (optional) Called when Registered Action is pressed and invokeApp is false, if true onNotification will be called (Android)
      onAction: function (notification) {
        console.log("ACTION:", notification.action);
        console.log("NOTIFICATION:", notification);
      },

      // (optional) Called when the user fails to register for remote notifications. Typically occurs when APNS is having issues, or the device is a simulator. (iOS)
      onRegistrationError: function (err) {
        console.error(err.message, err);
      },

      // Should the initial notification be popped automatically
      popInitialNotification: true,
      requestPermissions: true,
    });
  }, []);

  useEffect(() => {
    const unsubscribeMessage = messaging().onMessage(async remoteMessage => {
      console.log("Recieved in foreground", remoteMessage);
      emitNotificationReceived();
      // iOS shows pushes that have a "notification" block by itself (firebase.json foreground options).
      // Data-only pushes (no "notification" block) are never shown by iOS, so show them here.
      if (Platform.OS === 'android' || !remoteMessage.notification) {
        displayForegroundNotification(remoteMessage).catch(error => console.log('Unable to display notification', error));
      }
    });
    // Tap on a notification shown by displayForegroundNotification
    const unsubscribeNotifee = notifee.onForegroundEvent(({ type, detail }) => {
      if (type === EventType.PRESS) openFromNotification(detail.notification?.data);
    });
    // App opened by tapping a notifee notification while it was closed.
    notifee.getInitialNotification().then(initial => {
      if (initial) openFromNotification(initial.notification?.data);
    });
    return () => {
      unsubscribeMessage();
      unsubscribeNotifee();
    };
  }, [])
  return null
};
