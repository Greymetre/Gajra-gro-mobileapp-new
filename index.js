/**
 * @format
 */

import {AppRegistry, Platform} from 'react-native';
import {displayForegroundNotification} from './src/utils/ForegroundHandler';
import App from './App';
import {name as appName} from './app.json';
import messaging from '@react-native-firebase/messaging';
import notifee, {EventType} from '@notifee/react-native';
import {openFromNotification} from './src/utils/notificationNavigation';

messaging().setBackgroundMessageHandler(async remoteMessage => {
    console.log('Message handled in the background, index.js!', remoteMessage);
    // iOS never shows data-only pushes by itself (Android's push service already does), so show them here.
    if (Platform.OS === 'ios' && !remoteMessage.notification) {
        await displayForegroundNotification(remoteMessage).catch(error => console.log('Unable to display notification', error));
    }
});
// Tap on a notifee notification while the app is in the background.
notifee.onBackgroundEvent(async ({type, detail}) => {
  if (type === EventType.PRESS) {
    openFromNotification(detail.notification?.data);
  }
});
notifee.registerForegroundService((notification) => {
    return new Promise(() => {
        console.log(notification, 'rrrrrrrrrrrrrr')
      // Long running task...
    });
  });
  
AppRegistry.registerComponent(appName, () => App);
