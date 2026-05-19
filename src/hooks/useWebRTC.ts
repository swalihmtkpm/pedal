/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from 'react';
import { db, auth } from '../lib/firebase';
import { 
  collection, 
  doc, 
  onSnapshot, 
  setDoc, 
  addDoc, 
  query, 
  where, 
  deleteDoc, 
  getDocs,
  Timestamp 
} from 'firebase/firestore';
import { Signal } from '../types';

const configuration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ]
};

export function useWebRTC(isBroadcaster: boolean) {
  const [stream, setStream] = useState<MediaStream | null>(null);
  const pcsRef = useRef<{ [key: string]: RTCPeerConnection }>({});
  const [status, setStatus] = useState<string>('Idle');

  // Handle signaling for broadcaster
  useEffect(() => {
    if (!isBroadcaster || !stream) return;

    // Listen for join requests or answers
    const q = query(
      collection(db, 'signaling'),
      where('to', '==', 'broadcaster')
    );

    const unsubscribe = onSnapshot(q, async (snapshot) => {
      for (const change of snapshot.docChanges()) {
        if (change.type === 'added') {
          const signal = { id: change.doc.id, ...change.doc.data() } as Signal;
          const viewerId = signal.from;

          if (signal.type === 'answer') {
            await pcsRef.current[viewerId]?.setRemoteDescription(new RTCSessionDescription(JSON.parse(signal.data)));
          } else if (signal.type === 'candidate') {
            await pcsRef.current[viewerId]?.addIceCandidate(new RTCIceCandidate(JSON.parse(signal.data)));
          }

          // Delete signal after processing
          deleteDoc(doc(db, 'signaling', change.doc.id));
        }
      }
    });

    return () => unsubscribe();
  }, [isBroadcaster, stream]);

  // Function to initiate connection with a viewer (called when viewer joins)
  // Or simpler: Viewer writes a "join" request, broadcaster detects and creates offer.
  
  // Viewer logic
  useEffect(() => {
    if (isBroadcaster) return;
    // ... viewer logic from before ...
  }, [isBroadcaster]);

  return { stream, setStream, status, setStatus, pcsRef };
}
