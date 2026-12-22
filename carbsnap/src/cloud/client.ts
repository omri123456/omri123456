import AsyncStorage from '@react-native-async-storage/async-storage';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
/** The publishable (anon) key. It is meant to be public: the database's own rules decide what each person can read. */
const key = process.env.EXPO_PUBLIC_SUPABASE_KEY;

/** Null when the build has no server. The app then works on one device, with nothing leaving it. */
export const cloud: SupabaseClient | null = url && key
  ? createClient(url, key, { auth: { storage: AsyncStorage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false } })
  : null;
