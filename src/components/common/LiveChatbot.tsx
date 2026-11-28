import React, { useState, useRef, useEffect } from 'react';
import {
  MessageSquare,
  X,
  Send,
  Bot,
  Sparkles,
  RotateCcw,
  Maximize2,
  Minimize2,
  Copy,
  Check,
  Terminal,
  ArrowRight,
  Wrench,
  ShieldAlert,
  Plus,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useOffline } from '../../context/OfflineContext';
import { usePlatformConfig } from '../../context/PlatformConfigContext';
import { getAuthHeaders } from '../../lib/firebase';
import {
  AiChatThreadRecord,
  AiModelPreference,
  firestoreService,
} from '../../services/firestoreService';

interface ChatMessage {
  id: string;
  sender: 'user' | 'assistant';
  text: string;
  modelUsed?: string;
  offlineFallback?: boolean;
  timestamp: string;
}

function formatModelLabel(model?: string): string {
  if (!model) return 'Hydrogen';
  if (model.includes('flash-lite') || model === 'flash_lite') return 'Flash Lite';
  if (model.includes('hydrogen')) return 'Hydrogen';
  return model;
}

export const LiveChatbot: React.FC = () => {
  const { user, currentView, navigateTo } = useAuth();
  const { isOnline } = useOffline();
  const { settings } = usePlatformConfig();

  const [isOpen, setIsOpen] = useState(false);
  const [isExpanded, setIsExpanded] = useState(false);
  const [inputText, setInputText] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [unreadCount, setUnreadCount] = useState(1);
  const [modelPreference, setModelPreference] = useState<AiModelPreference>('auto');
  const [threadId, setThreadId] = useState<string>(() => `copilot-${Date.now().toString(36)}`);
  const [savedThreads, setSavedThreads] = useState<AiChatThreadRecord[]>([]);

  const storageKey = `netmentor_live_chat_${user?.id || 'guest'}`;
  const defaultWelcome: ChatMessage = {
    id: 'welcome-1',
    sender: 'assistant',
    text: `Hello! I'm your NetOps AI Copilot. Whether you need assistance troubleshooting a Cisco IOS VLAN trunk, verifying motherboard power rails with a multimeter, or navigating your training tracks, I'm here 24/7 to help.`,
    modelUsed: 'gemini-4-hydrogen',
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
  };

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved) as ChatMessage[];
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {
      // Ignore storage read errors
    }
    return [defaultWelcome];
  });

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages.slice(-30)));
    } catch {
      // Ignore storage errors
    }
  }, [messages, storageKey]);

  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      scrollToBottom();
    }
  }, [isOpen, messages, isLoading]);

  useEffect(() => {
    if (!user || user.isDemoPersona || !isOnline) return;
    let cancelled = false;
    firestoreService
      .listUserChatThreads(user.id, 'copilot')
      .then((threads) => {
        if (!cancelled && threads.length > 0) {
          setSavedThreads(threads);
        }
      })
      .catch(() => {
        // Non-fatal fallback to localStorage
      });
    return () => {
      cancelled = true;
    };
  }, [user, isOnline]);

  const persistThread = async (nextMessages: ChatMessage[], pref: AiModelPreference) => {
    if (!user || user.isDemoPersona || !isOnline) return;
    const firstUserMsg = nextMessages.find((m) => m.sender === 'user')?.text || 'NetOps Copilot Thread';
    const lastAssistant = [...nextMessages].reverse().find((m) => m.sender === 'assistant');
    try {
      const saved = await firestoreService.saveChatThread({
        id: threadId,
        userId: user.id,
        surface: 'copilot',
        title: firstUserMsg.slice(0, 80),
        modelPreference: pref,
        lastModelUsed: lastAssistant?.modelUsed || 'gemini-4-hydrogen',
        messages: nextMessages.map((m) => ({
          id: m.id,
          role: m.sender === 'user' ? 'user' : 'assistant',
          text: m.text,
          modelUsed: m.modelUsed,
          timestamp: m.timestamp,
        })),
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      });
      setSavedThreads((prev) => {
        const rest = prev.filter((t) => t.id !== saved.id);
        return [saved, ...rest].slice(0, 12);
      });
    } catch {
      // Non-fatal
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleNewThread = () => {
    setThreadId(`copilot-${Date.now().toString(36)}`);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        sender: 'assistant',
        text: `Started a fresh thread. Ask any Cisco IOS, CompTIA A+, or 3D Lab question.`,
        modelUsed: modelPreference === 'flash_lite' ? 'gemini-3.1-flash-lite' : 'gemini-4-hydrogen',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
  };

  const handleSelectThread = (thread: AiChatThreadRecord) => {
    setThreadId(thread.id);
    setModelPreference(thread.modelPreference || 'auto');
    setMessages(
      thread.messages.map((m, idx) => ({
        id: m.id || `loaded-${idx}`,
        sender: m.role === 'user' ? 'user' : 'assistant',
        text: m.text,
        modelUsed: m.modelUsed,
        timestamp: m.timestamp,
      }))
    );
  };

  const handleSendMessage = async (textOverride?: string) => {
    const raw = textOverride || inputText;
    if (!raw.trim() || isLoading) return;

    const userMsg: ChatMessage = {
      id: `usr-${Date.now()}`,
      sender: 'user',
      text: raw.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const withUser = [...messages, userMsg];
    setMessages(withUser);
    setInputText('');

    if (!isOnline) {
      const offlineMsg: ChatMessage = {
        id: `ast-offline-${Date.now()}`,
        sender: 'assistant',
        text: 'Offline Mode Reference: Live AI chat requires connectivity. Meanwhile, open your cached Offline 8-Lab Pack or Free Pass 3D Hardware Lab for hands-on ATX & Cisco practice.',
        modelUsed: 'offline-fallback',
        offlineFallback: true,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, offlineMsg]);
      return;
    }

    if (!settings.liveChatbotEnabled) {
      setMessages((prev) => [
        ...prev,
        {
          id: `ast-policy-${Date.now()}`,
          sender: 'assistant',
          text: 'Live AI Copilot is temporarily paused by System Administrator policy. You can still launch interactive Labs and the Free Pass 3D Hardware Lab directly.',
          modelUsed: 'policy-notice',
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
      return;
    }

    setIsLoading(true);

    try {
      const headers = await getAuthHeaders();
      const response = await fetch('/api/live-chatbot/message', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: raw.trim(),
          history: messages.map((m) => ({ sender: m.sender, text: m.text })),
          currentView,
          modelPreference,
          userContext: {
            name: user?.name,
            track: user?.track,
          },
        }),
      });

      const data = await response.json();
      const replyText =
        response.status === 503 || data?.code === 'AI_DISABLED_BY_ADMIN'
          ? data.error || 'Live AI Copilot is disabled by System Administrator policy.'
          : response.status === 429
            ? data.error || 'Rate limit reached. Please wait a moment before sending another message.'
            : data.reply || "I'm processing your inquiry. Could you provide a bit more detail on the specific switch command or hardware component?";

      const assistantMsg: ChatMessage = {
        id: `ast-${Date.now()}`,
        sender: 'assistant',
        text: replyText,
        modelUsed: data.modelUsed || 'gemini-4-hydrogen',
        offlineFallback: Boolean(data.offlineFallback),
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      const finalMessages = [...withUser, assistantMsg];
      setMessages(finalMessages);
      void persistThread(finalMessages, modelPreference);
    } catch (err) {
      console.error('Chatbot error:', err);
      setMessages((prev) => [
        ...prev,
        {
          id: `ast-err-${Date.now()}`,
          sender: 'assistant',
          text: 'Connection hiccup — using deterministic fallback. For immediate hands-on diagnostics, open the 3D Hardware Lab or Labs Sandbox.',
          modelUsed: 'offline-fallback',
          offlineFallback: true,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  const quickMaintenanceScenarios = [
    { label: "Reset router configuration", prompt: "Scenario: Reset router configuration. How do I safely wipe untracked configs or perform a password recovery on a Cisco router while preserving running-config backups?" },
    { label: "Analyze port flap", prompt: "Scenario: Analyze port flap. Switchport Gi0/1 is experiencing intermittent carrier transitions. What Layer 1 and Layer 2 commands should I execute to isolate transceiver faults from duplex mismatches?" },
    { label: "Recover err-disabled port", prompt: "Scenario: Recover err-disabled port. An edge access port entered err-disabled state after a BPDU Guard violation. How do I clear the fault and set up auto-recovery?" },
    { label: "Diagnose MTU mismatch", prompt: "Scenario: Diagnose MTU mismatch. OSPF neighbor adjacency is stuck in EXSTART state between Area 0 routers. How do I verify interface MTU and resolve packet drops?" },
    { label: "Test ATX power rails", prompt: "Scenario: Test 24-Pin ATX power supply rails with a digital multimeter. A workstation fails to POST. How do I test +5VSB and bridge PS_ON# to verify DC voltages within ±5% tolerance?" }
  ];

  return (
    <>
      {/* Floating Trigger Button (Bottom-Right) */}
      {!isOpen && (
        <div className="fixed bottom-6 right-6 z-50">
          <button
            onClick={() => setIsOpen(true)}
            className="flex items-center gap-3 px-4 py-3 bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white font-mono text-xs font-bold rounded-full shadow-2xl shadow-blue-500/30 transition-all transform hover:scale-105 active:scale-95 border border-white/20 group"
            aria-label="Open Live AI Chatbot"
          >
            <div className="relative">
              <Bot className="w-5 h-5 text-white group-hover:rotate-12 transition-transform" />
              <span className="absolute -top-1 -right-1 w-2.5 h-2.5 bg-emerald-400 rounded-full ring-2 ring-slate-950"></span>
            </div>
            <span className="tracking-tight">Live AI Copilot</span>
            {unreadCount > 0 && (
              <span className="px-1.5 py-0.2 bg-rose-500 text-white rounded-full text-[10px] font-black font-sans">
                {unreadCount}
              </span>
            )}
          </button>
        </div>
      )}

      {/* Floating Live Chatbot Modal / Panel */}
      {isOpen && (
        <div
          className={`fixed z-50 transition-all duration-300 flex flex-col bg-slate-900 border border-slate-800 text-slate-100 shadow-2xl overflow-hidden ${
            isExpanded
              ? 'inset-4 md:inset-12 rounded-3xl'
              : 'bottom-4 right-4 md:bottom-6 md:right-6 w-[calc(100vw-2rem)] md:w-[440px] h-[600px] max-h-[85vh] rounded-2xl'
          }`}
        >
          {/* Header */}
          <div className="px-4 py-3 bg-slate-950 border-b border-slate-800 space-y-2 shrink-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-blue-600 to-indigo-600 flex items-center justify-center text-white shrink-0">
                  <Bot className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-white text-sm tracking-tight truncate">
                      NetOps AI Copilot
                    </span>
                    <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-500/30 text-emerald-400 font-mono text-[10px] font-bold">
                      Free Tier
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-400 truncate font-mono">
                    {user?.role || 'Guest'} • {currentView}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0 text-slate-400">
                <button
                  onClick={handleNewThread}
                  className="p-1.5 hover:text-white hover:bg-slate-800 rounded-lg transition"
                  title="New chat thread"
                >
                  <Plus className="w-4 h-4" />
                </button>
                <button
                  onClick={handleNewThread}
                  className="p-1.5 hover:text-white hover:bg-slate-800 rounded-lg transition"
                  title="Reset conversation"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
                <button
                  onClick={() => setIsExpanded(!isExpanded)}
                  className="p-1.5 hover:text-white hover:bg-slate-800 rounded-lg transition hidden sm:inline-flex"
                  title={isExpanded ? 'Restore window' : 'Maximize window'}
                >
                  {isExpanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>
                <button
                  onClick={() => setIsOpen(false)}
                  className="p-1.5 hover:text-white hover:bg-slate-800 rounded-lg transition"
                  title="Close chat"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Model Routing Selector + Saved Threads */}
            <div className="flex items-center justify-between gap-2 font-mono text-[10px]">
              <div className="flex items-center gap-1 bg-slate-900 border border-slate-800 p-0.5 rounded-lg">
                {(
                  [
                    { id: 'auto', label: 'Auto' },
                    { id: 'hydrogen', label: 'Hydrogen' },
                    { id: 'flash_lite', label: 'Flash Lite' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setModelPreference(opt.id)}
                    className={`px-2 py-0.5 rounded transition ${
                      modelPreference === opt.id
                        ? 'bg-blue-600 text-white font-bold'
                        : 'text-slate-400 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {savedThreads.length > 0 && (
                <select
                  value={threadId}
                  onChange={(e) => {
                    const found = savedThreads.find((t) => t.id === e.target.value);
                    if (found) handleSelectThread(found);
                  }}
                  aria-label="Recent copilot threads"
                  className="bg-slate-900 border border-slate-800 rounded-lg px-2 py-0.5 text-slate-300 max-w-[160px] truncate focus:outline-none"
                >
                  <option value={threadId}>Active Thread</option>
                  {savedThreads.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {/* Quick Context Jump Alert inside Chat */}
          {!settings.liveChatbotEnabled ? (
            <div className="px-4 py-2 bg-amber-950/70 border-b border-amber-500/30 flex items-center justify-between text-xs font-mono text-amber-300">
              <span className="flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                <span>Paused by System Administrator Policy</span>
              </span>
              <button
                onClick={() => {
                  setIsOpen(false);
                  navigateTo('labs');
                }}
                className="text-[11px] text-amber-200 hover:underline flex items-center gap-0.5 font-bold"
              >
                <span>Open Labs</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          ) : (
            <div className="px-4 py-2 bg-blue-950/40 border-b border-blue-500/20 flex items-center justify-between text-xs font-mono text-blue-300">
              <span className="flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-cyan-400" />
                <span>Cisco CCNA & CompTIA A+ Grounded</span>
              </span>
              <button
                onClick={() => {
                  setIsOpen(false);
                  navigateTo(user?.role === 'student' ? 'tutor' : 'courses');
                }}
                className="text-[11px] text-cyan-400 hover:underline flex items-center gap-0.5 font-bold"
              >
                <span>{user?.role === 'student' ? 'Open Tutor Tab' : 'Browse Courses'}</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          )}

          {/* Messages Stream */}
          <div className="flex-1 p-4 overflow-y-auto space-y-4 font-sans text-xs sm:text-sm">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex gap-2.5 ${m.sender === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.sender === 'assistant' && (
                  <div className="w-7 h-7 rounded-lg bg-blue-950 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0 mt-0.5">
                    <Bot className="w-4 h-4" />
                  </div>
                )}

                <div className={`max-w-[85%] flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}>
                  <div className="flex items-center gap-1.5 mb-1 font-mono text-[10px] text-slate-500 flex-wrap">
                    <span>{m.sender === 'user' ? (user?.name || 'You') : 'NetOps Copilot'}</span>
                    {m.sender === 'assistant' && m.modelUsed && (
                      <span className="px-1.5 py-0.2 rounded bg-slate-950 border border-slate-800 text-cyan-300">
                        {formatModelLabel(m.modelUsed)}
                        {m.offlineFallback ? ' · Offline' : ''}
                      </span>
                    )}
                    <span>•</span>
                    <span>{m.timestamp}</span>
                  </div>

                  <div
                    className={`p-3.5 rounded-2xl leading-relaxed whitespace-pre-wrap break-words shadow-sm relative group ${
                      m.sender === 'user'
                        ? 'rounded-tr-none bg-blue-600 text-white'
                        : 'rounded-tl-none bg-slate-950 border border-slate-800 text-slate-200'
                    }`}
                  >
                    {m.text}

                    {m.sender === 'assistant' && (
                      <button
                        onClick={() => handleCopy(m.id, m.text)}
                        className="absolute top-2 right-2 opacity-0 group-hover:opacity-100 p-1 rounded bg-slate-900 border border-slate-700 text-slate-400 hover:text-white transition"
                        title="Copy message"
                      >
                        {copiedId === m.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}

            {isLoading && (
              <div className="flex gap-2.5 items-center text-slate-400 font-mono text-xs">
                <div className="w-7 h-7 rounded-lg bg-blue-950 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
                  <Bot className="w-4 h-4 animate-spin" />
                </div>
                <div className="p-3 bg-slate-950 border border-slate-800 rounded-xl rounded-tl-none text-slate-300">
                  <span>Routing via {modelPreference === 'flash_lite' ? 'Flash Lite' : modelPreference === 'hydrogen' ? 'Hydrogen' : 'Auto Router'}...</span>
                </div>
              </div>
            )}

            <div ref={messagesEndRef} />
          </div>

          {/* Quick-Action Maintenance Scenarios Bar */}
          <div className="px-3.5 py-2 bg-slate-950/80 border-t border-slate-800/90 flex items-center gap-1.5 overflow-x-auto no-scrollbar font-mono text-[11px]">
            <div className="flex items-center gap-1 text-cyan-400 shrink-0 font-bold uppercase text-[10px] mr-0.5">
              <Wrench className="w-3 h-3" />
              <span>Scenarios:</span>
            </div>
            {quickMaintenanceScenarios.map((s, idx) => (
              <button
                key={idx}
                onClick={() => handleSendMessage(s.prompt)}
                className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 hover:border-blue-500/50 text-slate-300 hover:text-white whitespace-nowrap transition shrink-0 flex items-center gap-1 shadow-xs"
              >
                <span>{s.label}</span>
              </button>
            ))}
          </div>

          {/* Input Box Footer */}
          <div className="p-3 bg-slate-950 border-t border-slate-800">
            <div className="relative bg-slate-900 rounded-xl border border-slate-800 focus-within:border-blue-500 transition shadow-inner">
              <textarea
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder="Ask about Cisco CLI commands, CompTIA A+ hardware, or portal navigation..."
                rows={2}
                className="w-full bg-transparent resize-none p-2.5 font-sans text-xs sm:text-sm text-white placeholder:text-slate-500 focus:outline-none"
              />

              <div className="flex items-center justify-between px-2.5 pb-2 pt-0.5">
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => {
                      setInputText((prev) => `${prev}\n\`\`\`cisco\nshow ip interface brief\n\`\`\``);
                    }}
                    className="p-1 rounded text-slate-400 hover:text-white hover:bg-slate-800 transition font-mono text-[10px] flex items-center gap-1"
                    title="Insert CLI snippet codeblock"
                  >
                    <Terminal className="w-3.5 h-3.5 text-cyan-400" />
                    <span className="hidden sm:inline">CLI Codeblock</span>
                  </button>
                </div>

                <div className="flex items-center gap-2">
                  <span className="hidden sm:inline font-mono text-[10px] text-slate-500">
                    Enter ↵
                  </span>
                  <button
                    onClick={() => handleSendMessage()}
                    disabled={isLoading || !inputText.trim()}
                    className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-50 text-white font-mono text-xs font-bold transition flex items-center gap-1 shadow-md shadow-blue-600/30"
                  >
                    <span>Send</span>
                    <Send className="w-3 h-3" />
                  </button>
                </div>
              </div>
            </div>
          </div>

        </div>
      )}
    </>
  );
};
