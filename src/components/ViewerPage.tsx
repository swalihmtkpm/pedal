/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Bike, 
  Map as MapIcon, 
  MessageSquare, 
  LogOut,
  Radio,
  History,
  Send,
  Users,
  VideoOff
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { db, auth } from '../lib/firebase';
import { doc, onSnapshot, collection, addDoc, query, orderBy, limit, where } from 'firebase/firestore';
import { LiveSession, Message, SavedRide, UserRole } from '../types';
import { formatDuration, cn } from '../lib/utils';
import { MapContainer, TileLayer, Polyline, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import { useWebRTC } from '../hooks/useWebRTC';
import { usePresence } from '../hooks/usePresence';

interface ViewerPageProps {
  onLogout: () => void;
}

export function ViewerPage({ onLogout }: ViewerPageProps) {
  const [session, setSession] = useState<LiveSession | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [rides, setRides] = useState<SavedRide[]>([]);
  const [newMessage, setNewMessage] = useState('');
  const [activeTab, setActiveTab] = useState<'live' | 'past'>('live');

  const videoRef = useRef<HTMLVideoElement>(null);
  const { stream, status } = useWebRTC(false);
  
  // Track presence
  usePresence(false);

  useEffect(() => {
    if (videoRef.current && stream) {
      videoRef.current.srcObject = stream;
    }
  }, [stream]);

  useEffect(() => {
    const unsubSession = onSnapshot(doc(db, 'sessions', 'active'), (doc) => {
      if (doc.exists()) setSession(doc.data() as LiveSession);
    });

    const unsubRides = onSnapshot(
      query(collection(db, 'rides'), where('isVisible', '==', true)),
      (snapshot) => {
        setRides(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as SavedRide)));
      }
    );

    return () => {
      unsubSession();
      unsubRides();
    };
  }, []);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newMessage.trim() || !auth.currentUser) return;
    try {
      await addDoc(collection(db, 'messages'), {
        text: newMessage,
        senderId: auth.currentUser.uid,
        timestamp: new Date().toISOString(),
      });
      setNewMessage('');
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="flex flex-col bg-[#050505] min-h-screen text-white p-6 font-sans overflow-hidden">
      {/* Header Section */}
      <header className="flex flex-wrap justify-between items-center mb-6 border-b border-white/10 pb-6 gap-4">
        <div className="flex items-center gap-6">
          <h1 className="text-4xl md:text-5xl font-black tracking-tighter leading-none italic">PEDALCAST</h1>
          {session?.isActive && (
            <div className="flex items-center bg-red-600 px-4 py-1 rounded-full">
              <span className="w-2 h-2 bg-white rounded-full animate-pulse mr-2"></span>
              <span className="text-[10px] font-bold uppercase tracking-widest">LIVE BROADCAST</span>
            </div>
          )}
        </div>
        
        <div className="flex items-center gap-8 md:gap-12 ml-auto">
          {session?.isActive && (
            <>
              <div className="flex flex-col items-end">
                <span className="label-caps">Distance</span>
                <span className="text-2xl stat-value">{(session?.distanceKm || 0).toFixed(2)} KM</span>
              </div>
              <div className="flex flex-col items-end">
                <span className="label-caps">Uptime</span>
                <span className="text-2xl stat-value">{formatDuration(session?.elapsedSeconds || 0)}</span>
              </div>
            </>
          )}
          <div className="flex gap-2">
            <button 
              onClick={() => setActiveTab(activeTab === 'past' ? 'live' : 'past')}
              className={cn("btn-bold", activeTab === 'past' && "bg-zinc-400")}
            >
              {activeTab === 'past' ? 'WATCH LIVE' : 'ARCHIVE'}
            </button>
            <button onClick={onLogout} className="btn-bold bg-zinc-800 text-white hover:bg-zinc-700">
              EXIT
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          {!session?.isActive && activeTab === 'live' ? (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="h-full flex flex-col items-center justify-center text-center space-y-12"
            >
              <div className="text-center">
                <h2 className="text-7xl font-black tracking-tighter italic leading-none mb-4 uppercase">Station Offline</h2>
                <p className="text-zinc-500 uppercase tracking-[0.3em] font-bold text-sm">Waiting for broadcaster signal</p>
              </div>
              
              <div className="flex gap-4">
                <button 
                  onClick={() => setActiveTab('past')}
                  className="btn-bold border border-white/10 bg-transparent text-white scale-110"
                >
                  Explore Archive
                </button>
              </div>
            </motion.div>
          ) : activeTab === 'live' ? (
            <motion.div 
              key="live"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              className="grid grid-cols-12 gap-6 h-full min-h-0"
            >
              <div className="col-span-12 lg:col-span-8 flex flex-col gap-6 min-h-0">
                <div className="relative flex-1 bg-zinc-900 overflow-hidden border border-white/5 shadow-2xl">
                  <video 
                    ref={videoRef} 
                    autoPlay 
                    playsInline 
                    className="w-full h-full object-cover"
                  />
                  
                  {/* Stats Overlay */}
                  <div className="absolute top-6 left-6 flex flex-col gap-1">
                    <span className="label-caps !text-zinc-400 bg-black/60 backdrop-blur px-2 py-1 inline-block">Position</span>
                    <div className="text-lg font-bold bg-black/60 backdrop-blur px-3 py-1 border border-white/10 capitalize">
                      {session?.currentPlace || "Rolling..."}
                    </div>
                  </div>
                  
                  <div className="absolute bottom-6 left-6 flex items-end gap-10">
                    <div className="flex flex-col">
                      <span className="text-6xl font-black leading-none italic tracking-tighter">
                        {(session?.currentSpeedKph || 0).toFixed(1)} <span className="text-xl">KM/H</span>
                      </span>
                      <span className="label-caps mt-2 !text-zinc-400">Pace</span>
                    </div>
                  </div>

                  <div className="absolute top-6 right-6">
                    <div className="flex items-center gap-2 bg-red-600 px-3 py-1 text-[10px] font-black uppercase tracking-widest border border-white/20">
                      <Radio size={12} className="animate-pulse" /> Signal Stable
                    </div>
                  </div>
                </div>

                {/* Map View */}
                <div className="h-[200px] bg-zinc-900 border border-white/10 overflow-hidden">
                   <MapContainer 
                      center={[session?.lastLat || 0, session?.lastLng || 0]} 
                      zoom={15} 
                      className="w-full h-full"
                    >
                      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                      {session?.route && session.route.length > 1 && (
                        <Polyline positions={session.route.map(p => [p.lat, p.lng])} color="white" weight={4} />
                      )}
                      {session?.lastLat && <Marker position={[session.lastLat, session.lastLng]} />}
                      <AutoCenter lat={session?.lastLat} lng={session?.lastLng} />
                    </MapContainer>
                </div>
              </div>

              {/* Interaction Panel */}
              <div className="col-span-12 lg:col-span-4 flex flex-col gap-6 min-h-0">
                <div className="bg-zinc-900 border border-white/10 flex flex-col h-full">
                  <div className="p-4 border-b border-white/5">
                    <h3 className="label-caps !text-zinc-500">Transmission</h3>
                  </div>
                  
                  <form onSubmit={sendMessage} className="p-4 border-b border-white/10 flex gap-2">
                    <input 
                      type="text" 
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      placeholder="MESSAGE TO RIDER"
                      className="flex-1 bg-black/40 border border-white/10 px-4 py-4 font-mono text-sm uppercase focus:outline-none focus:border-white/30"
                    />
                    <button type="submit" className="bg-white text-black px-6 font-black uppercase text-xs">
                      SEND
                    </button>
                  </form>

                  <div className="flex-1 flex flex-col items-center justify-center p-8 gap-6 opacity-20 text-center grayscale">
                    <Bike size={64} strokeWidth={1} />
                    <p className="text-[10px] uppercase font-black tracking-[0.4em] leading-relaxed">External viewer channel<br/>Secure link active</p>
                  </div>
                </div>
              </div>
            </motion.div>
          ) : (
            <motion.div key="past" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="h-full overflow-y-auto scrollbar-hide pb-20">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {rides.map(ride => (
                  <div key={ride.id}>
                    <RideCard ride={ride} />
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>
    </div>
  );
}

// Reused components from AdminDashboard logic
function RideCard({ ride }: { ride: SavedRide }) {
  return (
    <motion.div 
      layout
      className="bg-zinc-900 border border-white/5 overflow-hidden flex flex-col group h-full active:scale-95 transition-transform"
    >
      <div className="aspect-video relative overflow-hidden bg-black shrink-0">
        <video src={ride.videoUrl} className="w-full h-full object-cover grayscale group-hover:grayscale-0 transition-all duration-700" controls />
        <div className="absolute inset-0 bg-black/40 group-hover:bg-transparent transition-all pointer-events-none" />
      </div>
      <div className="p-6 flex flex-col flex-1 gap-4">
        <div className="flex-1">
          <h4 className="text-xl font-black italic tracking-tighter uppercase truncate">{ride.title}</h4>
          <p className="label-caps mt-1 !text-zinc-500">{new Date(ride.date).toLocaleDateString()} • {formatDuration(ride.durationSeconds)}</p>
        </div>
        <div className="flex items-center justify-between border-t border-white/5 pt-4">
          <span className="text-sm font-mono font-bold tracking-tighter">{ride.distanceKm.toFixed(1)} KM JOURNEY</span>
        </div>
      </div>
    </motion.div>
  );
}

function AutoCenter({ lat, lng }: { lat?: number, lng?: number }) {
  const map = useMap();
  useEffect(() => {
    if (lat && lng) {
      map.setView([lat, lng], map.getZoom());
    }
  }, [lat, lng, map]);
  return null;
}
