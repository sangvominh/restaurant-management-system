import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { ApiError } from '@/services/api-client';
import { getCustomer, logoutCustomer, type Session } from '@/services/customer-api';
import { readStorage, writeStorage } from '@/services/device-storage';

const KEY = 'restaurant_customer_token';
const CustomerContext = createContext<{
  session: Session | null; ready: boolean;
  signIn: (value: Session) => Promise<void>; signOut: () => Promise<void>;
} | null>(null);
export function CustomerProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const token = await readStorage(KEY);
        if (token) {
          const customer = await getCustomer(token);
          if (active) setSession({ token, customer });
        }
      } catch (error) {
        if (error instanceof ApiError && error.statusCode === 401) await writeStorage(KEY, null).catch(() => {});
      } finally { if (active) setReady(true); }
    })();
    return () => { active = false; };
  }, []);
  async function signIn(value: Session) {
    await writeStorage(KEY, value.token);
    setSession(value);
  }
  async function signOut() {
    const token = session?.token;
    await writeStorage(KEY, null);
    setSession(null);
    if (token) await logoutCustomer(token).catch(() => {});
  }
  return <CustomerContext.Provider value={{ session, ready, signIn, signOut }}>{children}</CustomerContext.Provider>;
}
export function useCustomer() {
  const value = useContext(CustomerContext);
  if (!value) throw new Error('CustomerProvider is required');
  return value;
}
