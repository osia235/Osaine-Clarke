/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useRef } from 'react';
import { 
  MessageSquare, 
  MapPin, 
  Search, 
  Image as ImageIcon, 
  Users, 
  Send, 
  Camera, 
  Sparkles,
  Loader2,
  ExternalLink,
  Info
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import Markdown from 'react-markdown';
import { cn } from './lib/utils';
import { searchJamaica, findPlacesInJamaica, analyzeImage, editImage, generateAvatar } from './services/geminiService';
import { LiveAssistantSession } from './services/liveService';

type Tab = 'chat' | 'explore' | 'places' | 'lab' | 'discovery' | 'profile' | 'live';

interface Message {
  id: string;
  userId: string;
  userName: string;
  userColor: string;
  userAvatar?: string;
  text: string;
  timestamp: string;
}

interface User {
  id: string;
  name: string;
  color: string;
  avatar?: string;
  location?: {
    lat: number;
    lng: number;
    region?: string;
  };
}

const getDistance = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const R = 6371; // Radius of the earth in km
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    0.5 - Math.cos(dLat)/2 + 
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    (1 - Math.cos(dLon))/2;

  return R * 2 * Math.asin(Math.sqrt(a));
};

export default function App() {
  const [activeTab, setActiveTab] = useState<Tab>('chat');
  const [messages, setMessages] = useState<Message[]>([]);
  const [activeUsers, setActiveUsers] = useState<User[]>([]);
  const [inputText, setInputText] = useState('');
  const [ws, setWs] = useState<WebSocket | null>(null);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [maxDistance, setMaxDistance] = useState<number>(50);
  
  // AI States
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResponse, setAiResponse] = useState<string | null>(null);
  const [aiSources, setAiSources] = useState<any[]>([]);
  const [aiPlaces, setAiPlaces] = useState<any[]>([]);
  const [labImage, setLabImage] = useState<string | null>(null);
  const [labResult, setLabResult] = useState<string | null>(null);
  const [labPrompt, setLabPrompt] = useState('');
  const [avatarPrompt, setAvatarPrompt] = useState('');
  const [isLiveActive, setIsLiveActive] = useState(false);
  const [liveStatus, setLiveStatus] = useState<'idle' | 'connecting' | 'active'>('idle');
  const [liveTranscript, setLiveTranscript] = useState('');
  const liveSessionRef = useRef<LiveAssistantSession | null>(null);

  const chatEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(`${protocol}//${window.location.host}`);
    
    socket.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'user:joined' || data.type === 'user:updated') {
        setActiveUsers(data.activeUsers);
        if (data.type === 'user:joined' && !currentUser) {
          setCurrentUser(data.user);
        }
        if (data.user.id === currentUser?.id) {
          setCurrentUser(data.user);
        }
      } else if (data.type === 'user:left') {
        setActiveUsers(data.activeUsers);
      } else if (data.type === 'chat:message') {
        setMessages(prev => [...prev, data]);
      }
    };

    setWs(socket);
    return () => socket.close();
  }, []);

  useEffect(() => {
    if (ws?.readyState === WebSocket.OPEN && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          ws.send(JSON.stringify({
            type: 'user:location',
            location: {
              lat: position.coords.latitude,
              lng: position.coords.longitude
            }
          }));
        },
        (error) => console.error("Geolocation error:", error),
        { enableHighAccuracy: true }
      );
    }
  }, [ws]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const sendMessage = () => {
    if (!inputText.trim() || !ws) return;
    ws.send(JSON.stringify({ type: 'chat:message', text: inputText }));
    setInputText('');
  };

  const handleSearch = async () => {
    if (!inputText.trim()) return;
    setAiLoading(true);
    setAiResponse(null);
    setAiSources([]);
    try {
      const result = await searchJamaica(inputText);
      setAiResponse(result.text);
      setAiSources(result.sources);
    } catch (error) {
      console.error(error);
      setAiResponse("Sorry, I couldn't find that data right now.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleFindPlaces = async () => {
    if (!inputText.trim()) return;
    setAiLoading(true);
    setAiResponse(null);
    setAiPlaces([]);
    try {
      const result = await findPlacesInJamaica(inputText);
      setAiResponse(result.text);
      setAiPlaces(result.places);
    } catch (error) {
      console.error(error);
      setAiResponse("Sorry, I couldn't find any places right now.");
    } finally {
      setAiLoading(false);
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setLabImage(reader.result as string);
        setLabResult(null);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleAnalyze = async () => {
    if (!labImage) return;
    setAiLoading(true);
    try {
      const result = await analyzeImage(labImage, labPrompt || "Analyze this image and tell me what you see in the context of Jamaica.");
      setLabResult(result);
    } catch (error) {
      console.error(error);
    } finally {
      setAiLoading(false);
    }
  };

  const handleEdit = async () => {
    if (!labImage || !labPrompt) return;
    setAiLoading(true);
    try {
      const result = await editImage(labImage, labPrompt);
      if (result) setLabImage(result);
    } catch (error) {
      console.error(error);
    } finally {
      setAiLoading(false);
    }
  };

  const handleAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file && ws) {
      const reader = new FileReader();
      reader.onloadend = () => {
        const base64 = reader.result as string;
        ws.send(JSON.stringify({ type: 'user:avatar', avatar: base64 }));
      };
      reader.readAsDataURL(file);
    }
  };

  const handleGenerateAvatar = async () => {
    if (!avatarPrompt || !ws) return;
    setAiLoading(true);
    try {
      const result = await generateAvatar(avatarPrompt);
      if (result) {
        ws.send(JSON.stringify({ type: 'user:avatar', avatar: result }));
      }
    } catch (error) {
      console.error(error);
    } finally {
      setAiLoading(false);
    }
  };

  const toggleLive = async () => {
    if (liveStatus === 'active' || liveStatus === 'connecting') {
      liveSessionRef.current?.stop();
      setLiveStatus('idle');
    } else {
      const session = new LiveAssistantSession(
        (text) => setLiveTranscript(text),
        (status) => setLiveStatus(status)
      );
      liveSessionRef.current = session;
      await session.start();
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f0] text-[#1a1a1a] font-serif">
      {/* Header */}
      <header className="bg-white border-b border-black/5 sticky top-0 z-50">
        <div className="max-w-4xl mx-auto px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-[#009B3A] rounded-lg flex items-center justify-center text-white font-bold">J</div>
            <h1 className="text-xl font-bold tracking-tight font-sans">JamLink</h1>
          </div>
          <div className="flex items-center gap-4 text-sm font-sans font-medium">
            <div className="flex items-center gap-1.5 text-[#009B3A]">
              <div className="w-2 h-2 bg-[#009B3A] rounded-full animate-pulse" />
              {activeUsers.length} Online
            </div>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto p-4 pb-24">
        <AnimatePresence mode="wait">
          {activeTab === 'chat' && (
            <motion.div 
              key="chat"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-4"
            >
              <div className="bg-white rounded-3xl shadow-sm border border-black/5 h-[60vh] flex flex-col overflow-hidden">
                <div className="p-4 border-b border-black/5 bg-gray-50/50 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-gray-400" />
                    <span className="text-xs uppercase tracking-widest font-sans font-bold text-gray-500">Global Chat</span>
                  </div>
                  {currentUser && (
                    <div className="text-xs font-sans font-medium px-2 py-1 rounded-full bg-white border border-black/5">
                      You: <span style={{ color: currentUser.color }}>{currentUser.name}</span>
                    </div>
                  )}
                </div>
                <div className="flex-1 overflow-y-auto p-4 space-y-4">
                  {messages.map((msg) => (
                    <div key={msg.id} className={cn("flex gap-3", msg.userId === currentUser?.id ? "flex-row-reverse" : "flex-row")}>
                      <div className="flex-shrink-0 mt-1">
                        {msg.userAvatar ? (
                          <img src={msg.userAvatar} className="w-8 h-8 rounded-full object-cover border border-black/5" alt={msg.userName} />
                        ) : (
                          <div className="w-8 h-8 rounded-full flex items-center justify-center text-white font-bold text-xs" style={{ backgroundColor: msg.userColor }}>
                            {msg.userName[0]}
                          </div>
                        )}
                      </div>
                      <div className={cn("flex flex-col", msg.userId === currentUser?.id ? "items-end" : "items-start")}>
                        <div className="flex items-center gap-2 mb-1">
                          <span className="text-[10px] font-sans font-bold uppercase tracking-wider" style={{ color: msg.userColor }}>
                            {msg.userName}
                          </span>
                          <span className="text-[10px] text-gray-400">
                            {new Date(msg.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                          </span>
                        </div>
                        <div className={cn(
                          "max-w-[100%] px-4 py-2 rounded-2xl text-sm font-sans",
                          msg.userId === currentUser?.id 
                            ? "bg-[#009B3A] text-white rounded-tr-none" 
                            : "bg-gray-100 text-gray-800 rounded-tl-none"
                        )}>
                          {msg.text}
                        </div>
                      </div>
                    </div>
                  ))}
                  <div ref={chatEndRef} />
                </div>
                <div className="p-4 border-t border-black/5 bg-white">
                  <div className="flex gap-2">
                    <input 
                      type="text" 
                      value={inputText}
                      onChange={(e) => setInputText(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && sendMessage()}
                      placeholder="Say something to the island..."
                      className="flex-1 bg-gray-100 border-none rounded-full px-4 py-2 text-sm font-sans focus:ring-2 focus:ring-[#009B3A]/20 transition-all"
                    />
                    <button 
                      onClick={sendMessage}
                      className="w-10 h-10 bg-[#009B3A] text-white rounded-full flex items-center justify-center hover:bg-[#007a2d] transition-colors"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              </div>
            </motion.div>
          )}

          {(activeTab === 'explore' || activeTab === 'places') && (
            <motion.div 
              key="ai"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="bg-white rounded-3xl p-6 shadow-sm border border-black/5">
                <div className="flex items-center gap-2 mb-4">
                  {activeTab === 'explore' ? <Search className="w-5 h-5 text-[#EF3340]" /> : <MapPin className="w-5 h-5 text-[#0077C8]" />}
                  <h2 className="text-lg font-bold font-sans">
                    {activeTab === 'explore' ? 'Jamaican Data Explorer' : 'Island Guide'}
                  </h2>
                </div>
                <div className="flex gap-2 mb-6">
                  <input 
                    type="text" 
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder={activeTab === 'explore' ? "Ask about events, news, or stats in Jamaica..." : "Find beaches, jerk spots, or hidden gems..."}
                    className="flex-1 bg-gray-50 border border-black/5 rounded-2xl px-4 py-3 text-sm font-sans focus:ring-2 focus:ring-black/5 outline-none"
                  />
                  <button 
                    onClick={activeTab === 'explore' ? handleSearch : handleFindPlaces}
                    disabled={aiLoading}
                    className="px-6 bg-black text-white rounded-2xl font-sans font-bold text-sm hover:bg-gray-800 transition-colors disabled:opacity-50"
                  >
                    {aiLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : 'Ask AI'}
                  </button>
                </div>

                {aiResponse && (
                  <div className="prose prose-sm max-w-none font-sans text-gray-700 bg-gray-50 p-6 rounded-2xl border border-black/5">
                    <Markdown>{aiResponse}</Markdown>
                    
                    {aiSources.length > 0 && (
                      <div className="mt-6 pt-6 border-t border-black/5">
                        <h4 className="text-xs font-bold uppercase tracking-widest mb-3 flex items-center gap-2">
                          <Info className="w-3 h-3" /> Sources
                        </h4>
                        <div className="flex flex-wrap gap-2">
                          {aiSources.map((source, i) => (
                            <a 
                              key={i} 
                              href={source.uri} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="text-[10px] bg-white border border-black/5 px-2 py-1 rounded-md hover:border-black/20 transition-colors flex items-center gap-1"
                            >
                              {source.title || 'Source'} <ExternalLink className="w-2 h-2" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}

                    {aiPlaces.length > 0 && (
                      <div className="mt-6 pt-6 border-t border-black/5">
                        <h4 className="text-xs font-bold uppercase tracking-widest mb-3 flex items-center gap-2">
                          <MapPin className="w-3 h-3" /> Places
                        </h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {aiPlaces.map((place, i) => (
                            <a 
                              key={i} 
                              href={place.uri} 
                              target="_blank" 
                              rel="noopener noreferrer"
                              className="p-3 bg-white border border-black/5 rounded-xl hover:border-[#0077C8] transition-colors flex items-center justify-between group"
                            >
                              <span className="text-xs font-bold font-sans">{place.title || 'View on Maps'}</span>
                              <ExternalLink className="w-3 h-3 text-gray-400 group-hover:text-[#0077C8]" />
                            </a>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}

          {activeTab === 'lab' && (
            <motion.div 
              key="lab"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="bg-white rounded-3xl p-6 shadow-sm border border-black/5">
                <div className="flex items-center gap-2 mb-6">
                  <Sparkles className="w-5 h-5 text-[#FFD700]" />
                  <h2 className="text-lg font-bold font-sans">Island Image Lab</h2>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="space-y-4">
                    <div 
                      className="aspect-square bg-gray-50 rounded-2xl border-2 border-dashed border-gray-200 flex flex-col items-center justify-center relative overflow-hidden group cursor-pointer"
                      onClick={() => document.getElementById('file-upload')?.click()}
                    >
                      {labImage ? (
                        <img src={labImage} className="w-full h-full object-cover" alt="Upload" />
                      ) : (
                        <>
                          <Camera className="w-8 h-8 text-gray-300 mb-2" />
                          <p className="text-xs font-sans text-gray-400">Click to upload a photo</p>
                        </>
                      )}
                      <input 
                        id="file-upload" 
                        type="file" 
                        className="hidden" 
                        accept="image/*" 
                        onChange={handleImageUpload} 
                      />
                    </div>
                    <textarea 
                      value={labPrompt}
                      onChange={(e) => setLabPrompt(e.target.value)}
                      placeholder="Describe what to edit or ask a question about the image..."
                      className="w-full bg-gray-50 border border-black/5 rounded-2xl p-4 text-sm font-sans min-h-[100px] focus:ring-2 focus:ring-black/5 outline-none resize-none"
                    />
                    <div className="flex gap-2">
                      <button 
                        onClick={handleAnalyze}
                        disabled={aiLoading || !labImage}
                        className="flex-1 py-3 bg-black text-white rounded-xl font-sans font-bold text-xs hover:bg-gray-800 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {aiLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Search className="w-3 h-3" />}
                        Analyze
                      </button>
                      <button 
                        onClick={handleEdit}
                        disabled={aiLoading || !labImage || !labPrompt}
                        className="flex-1 py-3 bg-[#FFD700] text-black rounded-xl font-sans font-bold text-xs hover:bg-[#e6c200] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {aiLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Sparkles className="w-3 h-3" />}
                        AI Edit
                      </button>
                    </div>
                  </div>

                  <div className="bg-gray-50 rounded-2xl p-6 border border-black/5 min-h-[300px]">
                    <h3 className="text-[10px] font-sans font-bold uppercase tracking-widest text-gray-400 mb-4">AI Result</h3>
                    {labResult ? (
                      <div className="prose prose-sm font-sans text-gray-700">
                        <Markdown>{labResult}</Markdown>
                      </div>
                    ) : (
                      <div className="h-full flex flex-col items-center justify-center text-center text-gray-400">
                        <ImageIcon className="w-8 h-8 mb-2 opacity-20" />
                        <p className="text-xs font-sans">Results will appear here after analysis or editing.</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          )}
          {activeTab === 'discovery' && (
            <motion.div 
              key="discovery"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="bg-white rounded-3xl p-6 shadow-sm border border-black/5">
                <div className="flex items-center justify-between mb-6">
                  <div className="flex items-center gap-2">
                    <Users className="w-5 h-5 text-[#009B3A]" />
                    <h2 className="text-lg font-bold font-sans">Nearby Island Hoppers</h2>
                  </div>
                  <div className="flex items-center gap-4">
                    <span className="text-xs font-sans font-bold text-gray-400 uppercase tracking-widest">Filter: {maxDistance}km</span>
                    <input 
                      type="range" 
                      min="5" 
                      max="200" 
                      step="5"
                      value={maxDistance}
                      onChange={(e) => setMaxDistance(Number(e.target.value))}
                      className="w-24 h-1.5 bg-gray-200 rounded-lg appearance-none cursor-pointer accent-[#009B3A]"
                    />
                  </div>
                </div>

                {!currentUser?.location ? (
                  <div className="p-12 text-center bg-gray-50 rounded-2xl border border-dashed border-gray-200">
                    <MapPin className="w-8 h-8 text-gray-300 mx-auto mb-3" />
                    <p className="text-sm font-sans text-gray-500">Enable location to see who's nearby on the island.</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {activeUsers
                      .filter(u => u.id !== currentUser.id && u.location)
                      .map(u => {
                        const dist = getDistance(
                          currentUser.location!.lat, 
                          currentUser.location!.lng, 
                          u.location!.lat, 
                          u.location!.lng
                        );
                        return { ...u, distance: dist };
                      })
                      .filter(u => u.distance <= maxDistance)
                      .sort((a, b) => a.distance - b.distance)
                      .map(u => (
                        <div key={u.id} className="p-4 bg-gray-50 rounded-2xl border border-black/5 flex items-center justify-between group hover:border-[#009B3A] transition-colors">
                          <div className="flex items-center gap-3">
                            {u.avatar ? (
                              <img src={u.avatar} className="w-10 h-10 rounded-full object-cover border border-black/5" alt={u.name} />
                            ) : (
                              <div className="w-10 h-10 rounded-full flex items-center justify-center text-white font-bold text-sm" style={{ backgroundColor: u.color }}>
                                {u.name[0]}
                              </div>
                            )}
                            <div>
                              <h3 className="text-sm font-bold font-sans">{u.name}</h3>
                              <p className="text-[10px] text-gray-400 font-sans uppercase tracking-wider">
                                {u.distance < 1 ? 'Less than 1 km away' : `${u.distance.toFixed(1)} km away`}
                              </p>
                            </div>
                          </div>
                          <button 
                            onClick={() => {
                              setActiveTab('chat');
                              setInputText(`@${u.name} `);
                            }}
                            className="p-2 bg-white border border-black/5 rounded-full text-gray-400 hover:text-[#009B3A] hover:border-[#009B3A] transition-all"
                          >
                            <MessageSquare className="w-4 h-4" />
                          </button>
                        </div>
                      ))}
                    {activeUsers.filter(u => u.id !== currentUser.id && u.location && getDistance(currentUser.location!.lat, currentUser.location!.lng, u.location!.lat, u.location!.lng) <= maxDistance).length === 0 && (
                      <div className="col-span-full p-12 text-center text-gray-400">
                        <Users className="w-8 h-8 mx-auto mb-2 opacity-20" />
                        <p className="text-xs font-sans">No one nearby within {maxDistance}km right now.</p>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </motion.div>
          )}
          {activeTab === 'live' && (
            <motion.div 
              key="live"
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="flex flex-col items-center justify-center min-h-[60vh] space-y-8"
            >
              <div className="relative">
                <div className={cn(
                  "w-48 h-48 rounded-full flex items-center justify-center transition-all duration-500",
                  liveStatus === 'active' ? "bg-[#009B3A] shadow-[0_0_50px_rgba(0,155,58,0.3)] scale-110" : "bg-gray-200"
                )}>
                  {liveStatus === 'active' ? (
                    <div className="flex items-end gap-1 h-12">
                      {[1, 2, 3, 4, 5].map((i) => (
                        <motion.div
                          key={i}
                          animate={{ height: [10, 40, 15, 35, 10] }}
                          transition={{ repeat: Infinity, duration: 0.6, delay: i * 0.1 }}
                          className="w-1.5 bg-white rounded-full"
                        />
                      ))}
                    </div>
                  ) : (
                    <Sparkles className="w-16 h-16 text-gray-400" />
                  )}
                </div>
                {liveStatus === 'active' && (
                  <motion.div
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    className="absolute -top-2 -right-2 bg-red-500 text-white text-[10px] font-bold px-2 py-1 rounded-full uppercase tracking-widest"
                  >
                    Live
                  </motion.div>
                )}
              </div>

              <div className="text-center space-y-2">
                <h2 className="text-2xl font-bold font-sans">
                  {liveStatus === 'idle' && "Ready to talk?"}
                  {liveStatus === 'connecting' && "Connecting to Island AI..."}
                  {liveStatus === 'active' && "I'm listening..."}
                </h2>
                <p className="text-sm text-gray-500 font-sans max-w-xs mx-auto">
                  {liveStatus === 'idle' && "Start a real-time voice conversation with your Jamaican AI assistant."}
                  {liveStatus === 'active' && (liveTranscript || "Ask me about the best jerk spots, Jamaican history, or just have a chat!")}
                </p>
              </div>

              <button
                onClick={toggleLive}
                className={cn(
                  "px-12 py-4 rounded-full font-sans font-bold text-lg transition-all shadow-xl",
                  liveStatus === 'active' 
                    ? "bg-red-500 text-white hover:bg-red-600" 
                    : "bg-[#009B3A] text-white hover:bg-[#007a2d]"
                )}
              >
                {liveStatus === 'active' ? "End Session" : "Start Conversation"}
              </button>
            </motion.div>
          )}

          {activeTab === 'profile' && (
            <motion.div 
              key="profile"
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              className="space-y-6"
            >
              <div className="bg-white rounded-3xl p-8 shadow-sm border border-black/5 text-center">
                <div className="relative w-32 h-32 mx-auto mb-6">
                  {currentUser?.avatar ? (
                    <img src={currentUser.avatar} className="w-full h-full rounded-full object-cover border-4 border-[#009B3A]" alt="Profile" />
                  ) : (
                    <div className="w-full h-full rounded-full flex items-center justify-center text-white text-4xl font-bold" style={{ backgroundColor: currentUser?.color }}>
                      {currentUser?.name[0]}
                    </div>
                  )}
                  <button 
                    onClick={() => document.getElementById('avatar-upload')?.click()}
                    className="absolute bottom-0 right-0 w-10 h-10 bg-black text-white rounded-full flex items-center justify-center border-4 border-white hover:bg-gray-800 transition-colors"
                  >
                    <Camera className="w-4 h-4" />
                  </button>
                  <input 
                    id="avatar-upload" 
                    type="file" 
                    className="hidden" 
                    accept="image/*" 
                    onChange={handleAvatarUpload} 
                  />
                </div>
                
                <h2 className="text-2xl font-bold font-sans mb-1">{currentUser?.name}</h2>
                <p className="text-sm text-gray-400 font-sans mb-8">Island Hopper ID: {currentUser?.id}</p>

                <div className="max-w-md mx-auto space-y-4">
                  <div className="p-6 bg-gray-50 rounded-2xl border border-black/5">
                    <h3 className="text-xs font-bold uppercase tracking-widest text-gray-400 mb-4 flex items-center justify-center gap-2">
                      <Sparkles className="w-3 h-3" /> AI Avatar Generator
                    </h3>
                    <div className="space-y-3">
                      <input 
                        type="text" 
                        value={avatarPrompt}
                        onChange={(e) => setAvatarPrompt(e.target.value)}
                        placeholder="Describe your vibe (e.g. 'Cool surfer in Negril')"
                        className="w-full bg-white border border-black/5 rounded-xl px-4 py-2 text-sm font-sans outline-none focus:ring-2 focus:ring-[#009B3A]/20"
                      />
                      <button 
                        onClick={handleGenerateAvatar}
                        disabled={aiLoading || !avatarPrompt}
                        className="w-full py-2 bg-[#009B3A] text-white rounded-xl font-sans font-bold text-xs hover:bg-[#007a2d] transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {aiLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Generate with AI'}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </main>

      {/* Navigation */}
      <nav className="fixed bottom-6 left-1/2 -translate-x-1/2 bg-white/80 backdrop-blur-xl border border-black/5 rounded-full px-2 py-2 shadow-2xl z-50 flex items-center gap-1">
        <NavButton 
          active={activeTab === 'chat'} 
          onClick={() => setActiveTab('chat')}
          icon={<MessageSquare className="w-5 h-5" />}
          label="Chat"
        />
        <NavButton 
          active={activeTab === 'live'} 
          onClick={() => setActiveTab('live')}
          icon={<Sparkles className="w-5 h-5" />}
          label="Live"
        />
        <NavButton 
          active={activeTab === 'discovery'} 
          onClick={() => setActiveTab('discovery')}
          icon={<Users className="w-5 h-5" />}
          label="Nearby"
        />
        <NavButton 
          active={activeTab === 'explore'} 
          onClick={() => setActiveTab('explore')}
          icon={<Search className="w-5 h-5" />}
          label="Explore"
        />
        <NavButton 
          active={activeTab === 'places'} 
          onClick={() => setActiveTab('places')}
          icon={<MapPin className="w-5 h-5" />}
          label="Places"
        />
        <NavButton 
          active={activeTab === 'lab'} 
          onClick={() => setActiveTab('lab')}
          icon={<Sparkles className="w-5 h-5" />}
          label="Lab"
        />
        <NavButton 
          active={activeTab === 'profile'} 
          onClick={() => setActiveTab('profile')}
          icon={currentUser?.avatar ? <img src={currentUser.avatar} className="w-5 h-5 rounded-full object-cover" /> : <Users className="w-5 h-5" />}
          label="Profile"
        />
      </nav>
    </div>
  );
}

function NavButton({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon: React.ReactNode; label: string }) {
  return (
    <button 
      onClick={onClick}
      className={cn(
        "flex items-center gap-2 px-4 py-2 rounded-full transition-all duration-300",
        active ? "bg-black text-white shadow-lg" : "text-gray-500 hover:bg-gray-100"
      )}
    >
      {icon}
      {active && <span className="text-xs font-sans font-bold">{label}</span>}
    </button>
  );
}
