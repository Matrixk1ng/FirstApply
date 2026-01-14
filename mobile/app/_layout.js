/**
 * FirstApply App Layout
 * =====================
 * Root layout for the Expo Router navigation.
 * 
 * This file handles:
 * 1. Notification permission requests
 * 2. Expo Push Token registration
 * 3. Notification response handling (opening job URLs)
 */

import { useEffect, useRef } from 'react';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { Platform, Linking, Alert } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';

// API URL from environment variable
// For Android Emulator: http://10.0.2.2:8000
// For physical device: http://YOUR_IP:8000
// For production: https://your-app.onrender.com
const API_URL = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:8000';

/**
 * Configure how notifications are handled when app is in foreground
 * 
 * This tells Expo to:
 * - Show the notification alert
 * - Play sound
 * - Set badge (iOS)
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,    // Show notification popup
    shouldPlaySound: true,    // Play notification sound
    shouldSetBadge: true,     // Update app badge (iOS)
  }),
});

/**
 * Register for push notifications and get Expo Push Token
 * 
 * @returns {Promise<string|null>} Expo Push Token or null if failed
 */
async function registerForPushNotifications() {
  let token = null;

  // Push notifications only work on physical devices
  if (!Device.isDevice) {
    console.log('[Notifications] Must use physical device for push notifications');
    // For emulator testing, we'll still try to get the token
  }

  // Check if we're on Android and set up the notification channel
  if (Platform.OS === 'android') {
    // Android requires a notification channel for Android 8.0+
    await Notifications.setNotificationChannelAsync('default', {
      name: 'default',
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: '#FF231F7C',
    });
  }

  // Check existing permission status
  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  // Request permission if not already granted
  if (existingStatus !== 'granted') {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  // If permission denied, alert the user
  if (finalStatus !== 'granted') {
    Alert.alert(
      'Notifications Disabled',
      'Enable notifications in settings to receive job alerts!',
      [{ text: 'OK' }]
    );
    return null;
  }

  try {
    // Get the Expo Push Token
    // This is the token we send to our backend
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    
    const tokenData = await Notifications.getExpoPushTokenAsync({
      projectId: projectId,
    });
    
    token = tokenData.data;
    console.log('[Notifications] Expo Push Token:', token);
  } catch (error) {
    console.error('[Notifications] Error getting push token:', error);
  }

  return token;
}

/**
 * Send the push token to our backend for storage
 * 
 * @param {string} token - Expo Push Token
 */
async function registerTokenWithBackend(token) {
  if (!token) return;

  try {
    const response = await fetch(`${API_URL}/register-token`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ token }),
    });

    if (response.ok) {
      console.log('[Backend] Token registered successfully');
    } else {
      console.error('[Backend] Failed to register token:', await response.text());
    }
  } catch (error) {
    console.error('[Backend] Error registering token:', error);
  }
}

/**
 * Root Layout Component
 */
export default function RootLayout() {
  // Ref to store notification response listener
  const notificationResponseListener = useRef();

  useEffect(() => {
    // Register for push notifications when app starts
    async function setupNotifications() {
      const token = await registerForPushNotifications();
      if (token) {
        await registerTokenWithBackend(token);
      }
    }

    setupNotifications();

    /**
     * Handle notification taps
     * 
     * When user taps a notification:
     * 1. Get the job URL from notification data
     * 2. Open it in the default browser
     */
    notificationResponseListener.current = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data;
        
        // If notification contains a URL, open it in browser
        if (data?.url) {
          console.log('[Notification] Opening URL:', data.url);
          Linking.openURL(data.url).catch((err) => {
            console.error('[Notification] Failed to open URL:', err);
          });
        }
      }
    );

    // Cleanup listener on unmount
    return () => {
      if (notificationResponseListener.current) {
        Notifications.removeNotificationSubscription(notificationResponseListener.current);
      }
    };
  }, []);

  return (
    <>
      {/* Status bar styling */}
      <StatusBar style="dark" />
      
      {/* Navigation stack */}
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: '#1a1a2e',
          },
          headerTintColor: '#ffffff',
          headerTitleStyle: {
            fontWeight: 'bold',
          },
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            title: 'FirstApply',
            headerTitleAlign: 'center',
          }}
        />
      </Stack>
    </>
  );
}
