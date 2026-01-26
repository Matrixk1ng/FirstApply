/**
 * FirstApply App Layout
 * =====================
 * Root layout handling:
 * 1. Authentication state
 * 2. Push notification setup
 * 3. Deep link handling for magic links
 */

import { useEffect, useRef } from "react";
import { Stack, useRouter, useSegments } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { Platform, Linking, View, ActivityIndicator } from "react-native";
import * as Notifications from "expo-notifications";
import * as Device from "expo-device";
import Constants from "expo-constants";
import { AuthProvider, useAuth } from "../lib/AuthContext";
import { supabase } from "../lib/supabase";
import { SafeAreaProvider } from "react-native-safe-area-context";

const API_URL = process.env.EXPO_PUBLIC_API_URL || "http://10.0.2.2:8000";

/**
 * Configure notification behavior when app is in foreground
 */
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldPlaySound: true,
    shouldSetBadge: true,
  }),
});

/**
 * Register for push notifications and get Expo Push Token
 */
async function registerForPushNotifications() {
  let token = null;

  if (!Device.isDevice) {
    console.log(
      "[Notifications] Must use physical device for push notifications",
    );
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "default",
      importance: Notifications.AndroidImportance.MAX,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#FF231F7C",
    });
  }

  const { status: existingStatus } = await Notifications.getPermissionsAsync();
  let finalStatus = existingStatus;

  if (existingStatus !== "granted") {
    const { status } = await Notifications.requestPermissionsAsync();
    finalStatus = status;
  }

  if (finalStatus !== "granted") {
    console.log("[Notifications] Permission not granted");
    return null;
  }

  try {
    const projectId = Constants.expoConfig?.extra?.eas?.projectId;
    const tokenData = await Notifications.getExpoPushTokenAsync({
      projectId: projectId,
    });
    token = tokenData.data;
    //console.log('[Notifications] Expo Push Token:', token);
  } catch (error) {
    //console.error('[Notifications] Error getting push token:', error);
  }

  return token;
}

/**
 * Send push token to backend
 */
async function registerTokenWithBackend(token) {
  if (!token) return;

  try {
    const response = await fetch(`${API_URL}/register-token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token }),
    });

    if (response.ok) {
      console.log("[Backend] Token registered successfully");
    } else {
      console.error(
        "[Backend] Failed to register token:",
        await response.text(),
      );
    }
  } catch (error) {
    console.error("[Backend] Error registering token:", error);
  }
}

/**
 * Main Navigation Component (inside AuthProvider)
 */
function RootLayoutNav() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const segments = useSegments();
  const notificationResponseListener = useRef();

  // Handle auth-based routing
  useEffect(() => {
    if (loading) return;

    const inAuthGroup = segments[0] === "auth";

    if (!user && !inAuthGroup) {
      // Not logged in and not on auth screen -> redirect to login
      console.log("[Auth] Redirecting to login");
      router.replace("/auth/");
    } else if (user && inAuthGroup) {
      // Logged in but on auth screen -> redirect to home
      console.log("[Auth] Redirecting to home");
      router.replace("/");
    }
  }, [user, loading, segments]);

  // Setup push notifications
  useEffect(() => {
    if (!user) return;
    async function setupNotifications() {
      const token = await registerForPushNotifications();
      if (token) {
        await registerTokenWithBackend(token);
      }
    }
    setupNotifications();

    // Handle notification taps - open job URL
    notificationResponseListener.current =
      Notifications.addNotificationResponseReceivedListener((response) => {
        const data = response.notification.request.content.data;
        if (data?.url) {
          //console.log('[Notification] Opening URL:', data.url);
          Linking.openURL(data.url).catch((err) => {
            //console.error('[Notification] Failed to open URL:', err);
          });
        }
      });

    return () => {
      if (notificationResponseListener.current) {
        Notifications.removeNotificationSubscription(
          notificationResponseListener.current,
        );
      }
    };
  }, [user]);

  // Handle deep links for magic link auth
  useEffect(() => {
    const handleDeepLink = async (url) => {
      //console.log('[DeepLink] Received:', url);

      if (url && url.includes("auth/callback")) {
        const hashPart = url.split("#")[1];
        if (hashPart) {
          const params = new URLSearchParams(hashPart);
          const accessToken = params.get("access_token");
          const refreshToken = params.get("refresh_token");

          if (accessToken && refreshToken) {
            //console.log('[DeepLink] Setting session from magic link');
            const { error } = await supabase.auth.setSession({
              access_token: accessToken,
              refresh_token: refreshToken,
            });
            if (error) {
              //console.error('[DeepLink] Error setting session:', error);
            }
          }
        }
      }
    };

    Linking.getInitialURL().then((url) => {
      if (url) handleDeepLink(url);
    });

    const subscription = Linking.addEventListener("url", (event) => {
      handleDeepLink(event.url);
    });

    return () => subscription.remove();
  }, []);

  // Show loading screen while checking auth
  if (loading) {
    return (
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: "#1a1a2e",
        }}
      >
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  return (
    <>
      <SafeAreaProvider>
        <StatusBar style="light" />
        <Stack
          screenOptions={{
            headerStyle: { backgroundColor: "#1a1a2e" },
            headerTintColor: "#ffffff",
            headerTitleStyle: { fontWeight: "bold" },
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="auth/index" options={{ headerShown: false }} />
          <Stack.Screen
            name="job/[id]"
            options={{
              title: "Job Details",
              headerShown: true,
            }}
          />
        </Stack>
      </SafeAreaProvider>
    </>
  );
}

/**
 * Root Layout - Wraps everything in AuthProvider
 */
export default function RootLayout() {
  return (
    <AuthProvider>
      <RootLayoutNav />
    </AuthProvider>
  );
}
