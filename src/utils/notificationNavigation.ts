import { createNavigationContainerRef } from '@react-navigation/native';
import navigationStrings from '../constants/navigationStrings';

// Single navigation ref shared by App.tsx and every push-notification handler.
export const navigationRef = createNavigationContainerRef<any>();

// Screens that live inside the bottom tab navigator (not in the root stack).
const TAB_SCREENS = ['Dashboard', 'Coupon Scan', 'History', 'Redeem History'];

// A tap that arrived before the logged-in screens were mounted (splash, login, cold start).
let pendingData: any = null;

// The main stack is mounted only after login; its first screen is the bottom tab (HOME).
const isMainStackReady = () =>
  navigationRef.isReady() &&
  !!navigationRef.getRootState()?.routeNames?.includes(navigationStrings.HOME);

const navigateTo = (data: any) => {
  const routeNames: string[] = navigationRef.getRootState()?.routeNames ?? [];
  const key = data?.customKey ? String(data.customKey) : '';

  if (key && routeNames.includes(key)) {
    navigationRef.navigate(key);
  } else if (key && TAB_SCREENS.includes(key)) {
    navigationRef.navigate(navigationStrings.HOME, { screen: key });
  } else {
    // No customKey (or an unknown one): open the notification list.
    navigationRef.navigate(navigationStrings.NOTIFICATIONS);
  }
};

// Call this from every "notification tapped" handler.
export const openFromNotification = (data: any) => {
  if (isMainStackReady()) {
    pendingData = null;
    navigateTo(data);
  } else {
    pendingData = data ?? {};
  }
};

// Called once the main stack is mounted (after splash / login).
export const flushPendingNotification = () => {
  if (pendingData && isMainStackReady()) {
    const data = pendingData;
    pendingData = null;
    navigateTo(data);
  }
};
