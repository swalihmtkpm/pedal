/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

export enum UserRole {
  ADMIN = 'admin',
  VIEWER = 'viewer',
  NONE = 'none',
}

export interface LocationPoint {
  lat: number;
  lng: number;
  timestamp: string;
}

export interface LiveSession {
  isActive: boolean;
  startTime?: string;
  viewerCount: number;
  currentPlace?: string;
  distanceKm: number;
  currentSpeedKph: number;
  elapsedSeconds: number;
  lastLat?: number;
  lastLng?: number;
  route: LocationPoint[];
  broadcasterId: string;
}

export interface Message {
  id?: string;
  text: string;
  senderId: string;
  timestamp: string;
}

export interface SavedRide {
  id?: string;
  title: string;
  date: string;
  durationSeconds: number;
  distanceKm: number;
  videoUrl: string;
  routeData: string; // JSON stringified route
  isVisible: boolean;
}

export interface AppSettings {
  adminPassword: string;
  viewerPassword: string;
}

export interface Signal {
  id?: string;
  type: 'offer' | 'answer' | 'candidate';
  data: string; // JSON stringified RTCSessionDescriptionInit or RTCIceCandidateInit
  from: string;
  to: string;
  timestamp: string;
}
