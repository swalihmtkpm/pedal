/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState, useEffect, useRef } from 'react';
import { db } from '../lib/firebase';
import { doc, updateDoc, arrayUnion, onSnapshot } from 'firebase/firestore';
import { LocationPoint, LiveSession } from '../types';
import { calculateDistance } from '../lib/utils';

export function useGPS(isActive: boolean, broadcasterId: string) {
  const [location, setLocation] = useState<LocationPoint | null>(null);
  const [distance, setDistance] = useState(0);
  const [route, setRoute] = useState<LocationPoint[]>([]);
  const lastPos = useRef<LocationPoint | null>(null);
  const watchId = useRef<number | null>(null);

  useEffect(() => {
    if (!isActive) {
      if (watchId.current !== null) {
        navigator.geolocation.clearWatch(watchId.current);
        watchId.current = null;
      }
      return;
    }

    watchId.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const newPoint: LocationPoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          timestamp: new Date().toISOString(),
        };

        setLocation(newPoint);
        setRoute(prev => [...prev, newPoint]);

        if (lastPos.current) {
          const d = calculateDistance(
            lastPos.current.lat, 
            lastPos.current.lng, 
            newPoint.lat, 
            newPoint.lng
          );
          if (d > 0.005) { // 5m threshold
            setDistance(prev => prev + d);
          }
        }

        lastPos.current = newPoint;

        // Reverse Geocoding
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${newPoint.lat}&lon=${newPoint.lng}`);
          const data = await res.json();
          const placeName = data.display_name.split(',')[0] || "Moving...";
          
          await updateDoc(doc(db, 'sessions', 'active'), {
            currentPlace: placeName
          });
        } catch (e) {}

        // Update Firestore
        try {
          await updateDoc(doc(db, 'sessions', 'active'), {
            lastLat: newPoint.lat,
            lastLng: newPoint.lng,
            distanceKm: distance,
            currentSpeedKph: (pos.coords.speed || 0) * 3.6,
            route: arrayUnion(newPoint),
          });
        } catch (e) {
          console.error("Firestore GPS update failed", e);
        }
      },
      (err) => console.error("GPS Error", err),
      { enableHighAccuracy: true }
    );

    return () => {
      if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current);
    };
  }, [isActive, distance]);

  return { location, distance, route, setDistance, setRoute };
}
