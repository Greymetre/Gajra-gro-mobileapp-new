import AsyncStorage from '@react-native-async-storage/async-storage';
import messaging from '@react-native-firebase/messaging';
import { DeviceEventEmitter } from 'react-native';
import { openFromNotification } from './notificationNavigation';

// Emitted when a push arrives or a notification is read, so the dashboard bell badge
// and the Notifications screen refresh.
export const NOTIFICATION_RECEIVED_EVENT = 'gro:notification-received';
export const emitNotificationReceived = () => DeviceEventEmitter.emit(NOTIFICATION_RECEIVED_EVENT);

export async function requestUserPermission() {
    const authStatus = await messaging().requestPermission();
    const enabled =
        authStatus === messaging.AuthorizationStatus.AUTHORIZED ||
        authStatus === messaging.AuthorizationStatus.PROVISIONAL;
    console.log(enabled, "ioodjfij")
    if (enabled) {
        console.log('Authorization status:', authStatus);
        await messaging().onTokenRefresh(async (newToken) => {
            // Handle the token refresh here
            console.log('FCM token refreshed:', newToken);
            await AsyncStorage.setItem('fcmToken', newToken)
            // You can update your server with the new token if necessary.
            // Example: send newToken to your server via an HTTP request.
        });

        // Clean up the listener when the component unmounts

        getToken()
    }
}


const getToken = async () => {


    try {
        const fcmToken = await messaging().getToken();
        if (fcmToken) {
            console.log(fcmToken, 'New Token')
            await AsyncStorage.setItem('fcmToken', fcmToken)
        }
    } catch (error) {
        console.log(error, 'error raised in fxmToken')
    }

}

// Registers the "notification tapped" listeners once (from App.tsx). Taps that arrive before
// the logged-in screens exist are queued and opened after login / splash (see notificationNavigation).
export const notificationListener = () => {
    const unsubscribe = messaging().onNotificationOpenedApp(remoteMessage => {
        console.log('Notification caused app to open from background state:', remoteMessage?.notification);
        if (remoteMessage) {
            openFromNotification(remoteMessage.data);
        }
    });

    messaging()
        .getInitialNotification()
        .then(remoteMessage => {
            if (remoteMessage) {
                console.log('Notification caused app to open from quit state:', remoteMessage.notification);
                openFromNotification(remoteMessage.data);
            }
        });

    return unsubscribe;
}
export const notificationListenerdummy = async () => {
    messaging().onNotificationOpenedApp(remoteMessage => {
        console.log('Notification caused app to open from background state:', remoteMessage?.notification);
    });



    messaging()
        .getInitialNotification()
        .then(remoteMessage => {

            console.log(
                'Notification caused app to open from quit state:',
                remoteMessage.notification,
            );

        });
}