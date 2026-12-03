import { useEffect } from 'react';

// Fires strictly AFTER its preceding lazy cabinet sibling has resolved Suspense & attached socket listeners
export default function CabinetMountedSignal({ onMounted }) {
  useEffect(() => {
    onMounted();
  }, [onMounted]);
  return null;
}
