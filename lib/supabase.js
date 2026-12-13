import 'react-native-url-polyfill/auto';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const publishableKey = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// Missing project settings intentionally keep the app in local-only mode.
export const supabase = url && publishableKey
  ? createClient(url, publishableKey, {
      auth: {
        storage: AsyncStorage,
        autoRefreshToken: true,
        persistSession: true,
        // Web password-recovery links carry a PKCE code in the URL. Electron's
        // kindred:// callback is handled explicitly by App.js instead.
        detectSessionInUrl: Platform.OS === 'web'
          && typeof window !== 'undefined'
          && window.location.protocol !== 'kindred:',
      },
    })
  : null;

