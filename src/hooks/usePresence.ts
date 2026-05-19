/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useEffect } from 'react';
import { db, auth } from '../lib/firebase';
import { doc, updateDoc, increment, onSnapshot } from 'firebase/firestore';

export function usePresence(isBroadcaster: boolean) {
  useEffect(() => {
    if (isBroadcaster) return;

    // Increment on mount
    const updateCount = async (val: number) => {
      try {
        await updateDoc(doc(db, 'sessions', 'active'), {
          viewerCount: increment(val)
        });
      } catch (e) {
        console.error("Presence update failed", e);
      }
    };

    updateCount(1);
    
    // Decrement on unmount
    return () => {
      updateCount(-1);
    };
  }, [isBroadcaster]);
}
