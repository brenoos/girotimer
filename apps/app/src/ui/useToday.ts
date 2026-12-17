import { useEffect, useState } from 'react';

const CHECK_MS = 60_000;

const startOfDay = () => {
  const date = new Date();
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/** Midnight of today; renders again when the day turns with the screen open. */
export function useToday(): number {
  const [today, setToday] = useState(startOfDay);
  useEffect(() => {
    const timer = setInterval(() => setToday(startOfDay()), CHECK_MS);
    return () => clearInterval(timer);
  }, []);
  return today;
}
