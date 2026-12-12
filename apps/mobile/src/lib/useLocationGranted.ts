import * as Location from 'expo-location';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

/** True once foreground location access is granted; re-checked when the app comes back to the front. */
export function useLocationGranted(): boolean {
  const [granted, setGranted] = useState(false);
  useEffect(() => {
    let live = true;
    const check = () =>
      Location.getForegroundPermissionsAsync()
        .then((p) => live && setGranted(p.granted))
        .catch(() => {});
    check();
    const sub = AppState.addEventListener('change', (s) => s === 'active' && check());
    const timer = setInterval(check, 4000);
    return () => {
      live = false;
      sub.remove();
      clearInterval(timer);
    };
  }, []);
  return granted;
}
