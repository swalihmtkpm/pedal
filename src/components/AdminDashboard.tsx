/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  Bike, 
  Map as MapIcon, 
  MessageSquare, 
  Settings as SettingsIcon, 
  History, 
  LogOut,
  Radio,
  Camera,
  RefreshCcw,
  Users,
  Play,
  Square
} from 'lucide-react';
import { motion, AnimatePresence } from 'framer-motion';
import { db, auth, storage } from '../lib/firebase';
import { doc, onSnapshot, updateDoc, setDoc, collection, addDoc, query, orderBy, limit, deleteDoc, getDocs, increment } from 'firebase/firestore';
import { ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { LiveSession, Message, SavedRide, UserRole, AppSettings } from '../types';
import { useGPS } from '../hooks/useGPS';
import { formatDuration, cn } from '../lib/utils';
import { 
  MapContainer, 
  TileLayer, 
  Polyline, 
  Marker, 
  useMap 
} from 'react-leaflet';
import L from 'leaflet';

// Fix for default marker icons
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

interface AdminDashboardProps {
  onLogout: () => void;
  settings: AppSettings;
}

export function AdminDashboard({ onLogout, settings }: AdminDashboardProps) {
  const [session, setSession] = useState<LiveSession | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [rides, setRides] = useState<SavedRide[]>([]);
  const [activeTab, setActiveTab] = useState<'live' | 'rides' | 'settings'>('live');
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('environment');
  const [viewerCount, setViewerCount] = useState(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const { location, distance, route, setDistance, setRoute } = useGPS(isBroadcasting, auth.currentUser?.uid || '');

  // Presence for broadcaster is handled differently (they see the count)
  // Viewers will increment the count

  // Elapsed Timer
  useEffect(() => {
    let interval: NodeJS.Timeout;
    if (isBroadcasting) {
      interval = setInterval(async () => {
        try {
          await updateDoc(doc(db, 'sessions', 'active'), {
            elapsedSeconds: increment(1)
          });
        } catch (e) {}
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [isBroadcasting]);

  // Subscriptions
  useEffect(() => {
    const unsubSession = onSnapshot(doc(db, 'sessions', 'active'), (doc) => {
      if (doc.exists()) setSession(doc.data() as LiveSession);
    });

    const unsubMessages = onSnapshot(
      query(collection(db, 'messages'), orderBy('timestamp', 'desc'), limit(50)),
      (snapshot) => {
        const msgs = snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Message));
        // Play sound if new message
        if (msgs.length > messages.length && messages.length > 0) {
          const audio = new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3');
          audio.play().catch(() => {});
        }
        setMessages(msgs);
      }
    );

    const unsubRides = onSnapshot(collection(db, 'rides'), (snapshot) => {
      setRides(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as SavedRide)));
    });

    return () => {
      unsubSession();
      unsubMessages();
      unsubRides();
    };
  }, [messages.length]);

  // Broadcast Logic
  const startBroadcast = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode },
        audio: true
      });
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;

      const startTime = new Date().toISOString();
      await setDoc(doc(db, 'sessions', 'active'), {
        isActive: true,
        startTime,
        viewerCount: 0,
        distanceKm: 0,
        currentSpeedKph: 0,
        elapsedSeconds: 0,
        route: [],
        broadcasterId: auth.currentUser?.uid || '',
      });

      // Recording
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      chunksRef.current = [];
      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      mediaRecorder.start();

      setIsBroadcasting(true);
      setDistance(0);
      setRoute([]);
    } catch (e) {
      alert("Permission denied or device not found.");
    }
  };

  const stopBroadcast = async () => {
    setIsBroadcasting(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach(t => t.stop());
    }

    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.stop();
      mediaRecorderRef.current.onstop = async () => {
        const blob = new Blob(chunksRef.current, { type: 'video/webm' });
        const rideId = Date.now().toString();
        const videoRef = ref(storage, `rides/${rideId}.webm`);
        
        // Upload
        const uploadResult = await uploadBytes(videoRef, blob);
        const url = await getDownloadURL(uploadResult.ref);

        // Save metadata
        await addDoc(collection(db, 'rides'), {
          title: `Journey on ${new Date().toLocaleDateString()}`,
          date: new Date().toISOString(),
          durationSeconds: session?.elapsedSeconds || 0,
          distanceKm: distance,
          videoUrl: url,
          routeData: JSON.stringify(route),
          isVisible: true,
        });

        await updateDoc(doc(db, 'sessions', 'active'), { isActive: false });
      };
    }
  };

  const flipCamera = async () => {
    const newMode = facingMode === 'user' ? 'environment' : 'user';
    setFacingMode(newMode);
    if (isBroadcasting) {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: newMode },
        audio: true
      });
      streamRef.current?.getTracks().forEach(t => t.stop());
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      // In a real app we'd update WebRTC tracks here
    }
  };

  return (
    <div className="flex flex-col bg-[#050505] min-h-screen text-white p-6 font-sans overflow-hidden">
      {/* Header Section */}
      <header className="flex flex-wrap justify-between items-center mb-6 border-b border-white/10 pb-6 gap-4">
        <div className="flex items-center gap-6">
          <h1 className="text-4xl md:text-5xl font-black tracking-tighter leading-none italic">PEDALCAST</h1>
          {isBroadcasting && (
            <div className="flex items-center bg-red-600 px-4 py-1 rounded-full">
              <span className="w-2 h-2 bg-white rounded-full animate-pulse mr-2"></span>
              <span className="text-[10px] font-bold uppercase tracking-widest text-white">LIVE BROADCAST</span>
            </div>
          )}
        </div>
        
        <div className="flex items-center gap-8 md:gap-12 ml-auto">
          <div className="flex flex-col items-end">
            <span className="label-caps">Viewer Count</span>
            <span className="text-2xl stat-value">{session?.viewerCount || 0}</span>
          </div>
          <div className="flex flex-col items-end">
            <span className="label-caps">Uptime</span>
            <span className="text-2xl stat-value">{formatDuration(session?.elapsedSeconds || 0)}</span>
          </div>
          <div className="flex gap-2">
            <button 
              onClick={() => setActiveTab(activeTab === 'settings' ? 'live' : 'settings')}
              className={cn("btn-bold !px-4", activeTab === 'settings' && "bg-zinc-400")}
            >
              <SettingsIcon size={18} />
            </button>
            <button 
              onClick={() => setActiveTab(activeTab === 'rides' ? 'live' : 'rides')}
              className={cn("btn-bold !px-4", activeTab === 'rides' && "bg-zinc-400")}
            >
              <History size={18} />
            </button>
            <button onClick={onLogout} className="btn-bold bg-zinc-800 text-white hover:bg-zinc-700">
              EXIT
            </button>
          </div>
        </div>
      </header>

      <div className="flex-1 overflow-hidden">
        <AnimatePresence mode="wait">
          {activeTab === 'live' && (
            <motion.div 
              key="live"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="grid grid-cols-12 gap-6 h-full min-h-0"
            >
              {/* Left Column: Video & Controls */}
              <div className="col-span-12 lg:col-span-8 flex flex-col gap-6 min-h-0">
                <div className="relative flex-1 bg-zinc-900 overflow-hidden border border-white/5 shadow-2xl min-h-[300px]">
                  <video 
                    ref={videoRef} 
                    autoPlay 
                    muted 
                    playsInline 
                    className="w-full h-full object-cover"
                  />
                  
                  {/* Stats Overlay on Video */}
                  <div className="absolute top-6 left-6 flex flex-col gap-1">
                    <span className="text-[10px] bg-black/60 backdrop-blur px-2 py-1 border border-white/10 uppercase tracking-widest text-zinc-400 font-bold">Current Location</span>
                    <div className="text-lg font-bold bg-black/60 backdrop-blur px-3 py-1 border border-white/10 capitalize">
                      {session?.currentPlace || "Tracking Route..."}
                    </div>
                  </div>
                  
                  <div className="absolute bottom-6 left-6 flex items-end gap-10">
                    <div className="flex flex-col">
                      <span className="text-6xl font-black leading-none italic tracking-tighter">
                        {(session?.currentSpeedKph || 0).toFixed(1)} <span className="text-xl">KM/H</span>
                      </span>
                      <span className="label-caps mt-2 !text-zinc-400">Current Speed</span>
                    </div>
                    <div className="flex flex-col">
                      <span className="text-6xl font-black leading-none italic tracking-tighter">
                        {(distance || 0).toFixed(2)} <span className="text-xl">KM</span>
                      </span>
                      <span className="label-caps mt-2 !text-zinc-400">Total Distance</span>
                    </div>
                  </div>

                  <div className="absolute top-6 right-6 flex flex-col gap-3">
                    <button onClick={flipCamera} className="bg-black/60 hover:bg-white/20 p-4 rounded-full backdrop-blur border border-white/20 transition-all">
                      <RefreshCcw size={24} />
                    </button>
                    {isBroadcasting && (
                      <div className="bg-red-600 p-4 rounded-full border border-white/20">
                         <Camera size={24} />
                      </div>
                    )}
                  </div>

                  {!isBroadcasting && (
                    <div className="absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-sm z-10">
                       <div className="text-center group cursor-pointer" onClick={startBroadcast}>
                          <div className="w-24 h-24 border-4 border-dashed border-white/20 rounded-full flex items-center justify-center mb-6 group-hover:border-primary transition-all">
                             <Radio size={48} className="text-white/20 group-hover:text-primary transition-all" />
                          </div>
                          <span className="btn-bold">Initialize Feed</span>
                       </div>
                    </div>
                  )}
                </div>

                {/* Control Bar */}
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 pb-2">
                  {!isBroadcasting ? (
                    <button 
                      onClick={startBroadcast}
                      className="col-span-2 bg-accent hover:bg-red-700 h-20 font-black text-2xl uppercase tracking-widest transition-all shadow-lg shadow-accent/20"
                    >
                      BEGIN JOURNEY
                    </button>
                  ) : (
                    <button 
                      onClick={stopBroadcast}
                      className="col-span-2 bg-red-600 hover:bg-red-700 h-20 font-black text-2xl uppercase tracking-widest transition-all shadow-lg shadow-red-600/20"
                    >
                      STOP BROADCAST
                    </button>
                  )}
                  <button onClick={flipCamera} className="bg-zinc-800 hover:bg-zinc-700 h-20 font-black text-xs uppercase tracking-widest border border-white/10">
                    FLIP CAMERA
                  </button>
                  <button className="bg-zinc-800 hover:bg-zinc-700 h-20 font-black text-xs uppercase tracking-widest border border-white/10">
                    MUTE MIC
                  </button>
                </div>
              </div>

              {/* Right Column: Map & Chat */}
              <div className="col-span-12 lg:col-span-4 flex flex-col gap-6 min-h-0">
                <div className="flex-1 bg-zinc-900 border border-white/10 relative overflow-hidden">
                   <MapContainer 
                      center={[location?.lat || 0, location?.lng || 0]} 
                      zoom={15} 
                      className="w-full h-full"
                    >
                      <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
                      {route.length > 1 && <Polyline positions={route.map(p => [p.lat, p.lng])} color="white" weight={4} opacity={1} />}
                      {location && <Marker position={[location.lat, location.lng]} />}
                      <AutoCenter lat={location?.lat} lng={location?.lng} />
                    </MapContainer>
                    <div className="absolute bottom-4 right-4 bg-black/80 backdrop-blur p-2 text-[10px] font-mono border border-white/10 z-[1000]">
                      GPS: {location?.lat.toFixed(4) || 0}° N, {location?.lng.toFixed(4) || 0}° W
                    </div>
                </div>

                {/* Messages Panel */}
                <div className="h-[300px] bg-zinc-900 border border-white/10 flex flex-col shadow-inner">
                  <div className="p-4 border-b border-white/5 flex justify-between items-center">
                    <h3 className="label-caps !text-zinc-500">Viewer Comms</h3>
                    <span className="bg-zinc-800 text-[8px] px-2 py-0.5 rounded text-zinc-400 font-black uppercase">Buffered</span>
                  </div>
                  <div className="flex-1 overflow-y-auto p-4 space-y-4 scrollbar-hide">
                    {messages.length === 0 ? (
                      <div className="h-full flex flex-col items-center justify-center opacity-10">
                        <MessageSquare size={48} strokeWidth={1} />
                      </div>
                    ) : (
                      messages.map((m) => (
                        <div key={m.id} className="flex gap-4 items-start group">
                          <span className="text-[10px] font-mono text-zinc-600 mt-1 shrink-0">{new Date(m.timestamp).toLocaleTimeString([], {hour: '2-digit', minute:'2-digit'})}</span>
                          <div>
                            <p className="text-sm leading-snug"><span className="font-bold text-zinc-400 mr-2">VIEWER:</span> {m.text}</p>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {activeTab === 'rides' && (
            <motion.div key="rides" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="h-full overflow-y-auto scrollbar-hide pb-20">
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                {rides.map(ride => (
                  <div key={ride.id}>
                    <RideCard ride={ride} isAdmin />
                  </div>
                ))}
              </div>
            </motion.div>
          )}

          {activeTab === 'settings' && (
            <motion.div key="settings" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="max-w-xl mx-auto py-12 w-full">
              <h2 className="text-4xl font-black italic tracking-tighter mb-8">STATION CONFIG</h2>
              <div className="space-y-8 bg-zinc-900 p-8 border border-white/10">
                <PasswordSection label="Admin Override" dbKey="adminPassword" currentValue={settings?.adminPassword || ''} />
                <PasswordSection label="Viewer Protocol" dbKey="viewerPassword" currentValue={settings?.viewerPassword || ''} />
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Footer / Saved Preview */}
      {activeTab === 'live' && (
        <footer className="mt-6 h-20 bg-zinc-900 border border-white/10 flex items-center px-6 gap-8 overflow-x-auto scrollbar-hide shrink-0">
          <div className="shrink-0 flex items-center gap-3">
            <div className="w-2 h-2 bg-zinc-700 rounded-px"></div>
            <span className="text-[10px] font-black uppercase text-zinc-500 tracking-widest">Recent Archive</span>
          </div>
          <div className="flex gap-4 overflow-hidden h-full py-4">
            {rides.slice(0, 3).map(ride => (
              <div key={ride.id} className="flex items-center gap-4 bg-black/40 px-4 py-2 border border-white/5 whitespace-nowrap min-w-0">
                 <div className="w-10 h-6 bg-zinc-800 rounded flex items-center justify-center text-[8px] font-black italic text-zinc-500">ARCH</div>
                 <div className="flex flex-col overflow-hidden">
                   <span className="text-xs font-bold truncate max-w-[150px]">{ride.title}</span>
                   <span className="text-[9px] text-zinc-500 font-bold uppercase tracking-tighter">{ride.distanceKm.toFixed(1)} KM • {ride.isVisible ? 'Public' : 'Solo'}</span>
                 </div>
              </div>
            ))}
          </div>
          <button 
            onClick={() => setActiveTab('rides')}
            className="ml-auto text-[10px] font-black uppercase tracking-widest text-zinc-400 border-b border-zinc-700 hover:text-white transition-all whitespace-nowrap"
          >
            Manage Library
          </button>
        </footer>
      )}
    </div>
  );
}

// Subcomponents
function StatCard({ label, value }: { label: string, value: string | number }) {
  return (
    <div className="glass p-4 rounded-2xl border border-white/5">
      <p className="text-[10px] uppercase font-black tracking-widest text-zinc-500 mb-1">{label}</p>
      <p className="text-lg font-bold font-mono tracking-tight">{value}</p>
    </div>
  );
}

function NavBtn({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: React.ReactNode, label: string }) {
  return (
    <button onClick={onClick} className={cn("flex flex-col items-center gap-1 transition-all", active ? "text-primary" : "text-zinc-500")}>
      {icon}
      <span className="text-[10px] font-bold uppercase tracking-tighter">{label}</span>
      {active && <motion.div layoutId="nav-dot" className="w-1 h-1 bg-primary rounded-full mt-0.5" />}
    </button>
  );
}

function PasswordSection({ label, dbKey, currentValue }: { label: string, dbKey: string, currentValue: string }) {
  const [value, setValue] = useState(currentValue);
  const [loading, setLoading] = useState(false);

  const handleUpdate = async () => {
    setLoading(true);
    await updateDoc(doc(db, 'settings', 'global'), { [dbKey]: value });
    setLoading(false);
    alert(`${label} updated`);
  };

  return (
    <div className="space-y-3">
      <label className="text-xs font-bold uppercase tracking-widest text-zinc-500">{label}</label>
      <div className="flex gap-2">
        <input 
          type="text" 
          value={value} 
          onChange={(e) => setValue(e.target.value)}
          className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 font-mono focus:outline-none focus:ring-2 focus:ring-primary/50"
        />
        <button 
          onClick={handleUpdate}
          disabled={loading}
          className="bg-zinc-100 text-zinc-950 font-bold px-6 rounded-xl hover:bg-white transition-all disabled:opacity-50"
        >
          {loading ? '...' : 'Save'}
        </button>
      </div>
    </div>
  );
}

function RideCard({ ride, isAdmin }: { ride: SavedRide, isAdmin?: boolean }) {
  const handleDelete = async () => {
    if (!confirm("Are you sure you want to delete this ride?")) return;
    await deleteDoc(doc(db, 'rides', ride.id!));
  };

  const toggleVisibility = async () => {
    await updateDoc(doc(db, 'rides', ride.id!), { isVisible: !ride.isVisible });
  };

  return (
    <motion.div 
      layout
      className="bg-zinc-900 border border-white/5 overflow-hidden flex flex-col group h-full"
    >
      <div className="aspect-video relative overflow-hidden bg-black shrink-0">
        <video src={ride.videoUrl} className="w-full h-full object-cover grayscale group-hover:grayscale-0 transition-all duration-700" />
        <div className="absolute inset-0 bg-black/40 group-hover:bg-transparent transition-all" />
      </div>
      <div className="p-6 flex flex-col flex-1 gap-4">
        <div className="flex-1">
          <h4 className="text-xl font-black italic tracking-tighter uppercase truncate">{ride.title}</h4>
          <p className="label-caps mt-1 !text-zinc-500">{new Date(ride.date).toLocaleDateString()} • {formatDuration(ride.durationSeconds)}</p>
        </div>
        <div className="flex items-center justify-between border-t border-white/5 pt-4">
          <span className="text-sm font-mono font-bold tracking-tighter">{ride.distanceKm.toFixed(1)} KM</span>
          <div className="flex gap-4">
            {isAdmin && (
              <>
                <button onClick={toggleVisibility} className={cn("text-[9px] font-black uppercase tracking-widest transition-all", ride.isVisible ? "text-secondary" : "text-zinc-600")}>
                  {ride.isVisible ? 'Public' : 'Solo'}
                </button>
                <button onClick={handleDelete} className="text-zinc-600 hover:text-accent">
                  <Square size={14} className="fill-current" />
                </button>
              </>
            )}
          </div>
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
