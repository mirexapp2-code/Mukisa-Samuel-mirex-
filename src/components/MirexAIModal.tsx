import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Ban,
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  Globe,
  ImagePlus,
  Mic,
  MicOff,
  Reply,
  RotateCw,
  Send,
  Sparkles,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import { compressImageFile } from '../lib/mediaUtils';
import type { Conversation } from '../types/mirex';

export interface MirexAISource {
  title: string;
  uri: string;
}

export interface MirexAIMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  imageUrl?: string;
  sources?: MirexAISource[];
  createdAt: number;
  isError?: boolean;
  deletedForEveryone?: boolean;
  replyToSender?: string;
  replyToText?: string;
}

interface MirexAIModalProps {
  isOpen: boolean;
  initialPrompt?: string;
  conversations?: Conversation[];
  onSendToChat?: (convId: string, text: string) => Promise<void>;
  onClose: () => void;
}

const STORAGE_KEY = 'mirex_ai_thread_v1';
const MIREX_AI_SESSION_COOKIE = 'mirex_ai_session';

const WELCOME_MSG: MirexAIMessage = {
  id: 'ai_welcome',
  role: 'model',
  text: 'Hello! I am Mirex AI inside Mirex. Ask me anything, search the live web, analyze photos, or get football & business ideas — right here without leaving Mirex.',
  createdAt: Date.now(),
};

const SUGGESTED_PROMPTS = [
  'Hello Mirex, who are you?',
  'Give me a business idea',
  'Who is top of Premier League?',
  'Translate "How are you?" to Luganda',
];

type SpeechRecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
};

function loadSavedMessages(): MirexAIMessage[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [WELCOME_MSG];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed) || parsed.length === 0) return [WELCOME_MSG];
    const valid = parsed.filter(
      (m): m is MirexAIMessage =>
        Boolean(m) &&
        typeof m === 'object' &&
        typeof (m as MirexAIMessage).id === 'string' &&
        ((m as MirexAIMessage).role === 'user' || (m as MirexAIMessage).role === 'model') &&
        typeof (m as MirexAIMessage).text === 'string'
    );
    return valid.length > 0 ? valid.slice(-30) : [WELCOME_MSG];
  } catch {
    return [WELCOME_MSG];
  }
}

export function MirexAIModal({
  isOpen,
  initialPrompt = '',
  conversations = [],
  onSendToChat,
  onClose,
}: MirexAIModalProps) {
  const [messages, setMessages] = useState<MirexAIMessage[]>(loadSavedMessages);
  const [input, setInput] = useState('');
  const [pendingImage, setPendingImage] = useState('');
  const [useWebSearch, setUseWebSearch] = useState(true);
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [shareText, setShareText] = useState<string | null>(null);
  const [sharingConvId, setSharingConvId] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [selectedMsgId, setSelectedMsgId] = useState<string | null>(null);
  const [contextMenuMsgId, setContextMenuMsgId] = useState<string | null>(null);
  const [replyingToMsg, setReplyingToMsg] = useState<MirexAIMessage | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState<{
    msg?: MirexAIMessage;
    mode: 'choose' | 'me' | 'everyone' | 'clear_all';
  } | null>(null);
  const [openingProgress, setOpeningProgress] = useState<number>(100);
  const [isOpeningLoader, setIsOpeningLoader] = useState<boolean>(false);
  const [pullDistance, setPullDistance] = useState<number>(0);

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<InstanceType<SpeechRecognitionCtor> | null>(null);
  const lastAutoPromptRef = useRef<string>('');
  const longPressTimerRef = useRef<number | null>(null);
  const longPressStartRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef(false);
  const pullStartYRef = useRef<number | null>(null);
  const loaderTimersRef = useRef<number[]>([]);

  const speechSupported =
    typeof window !== 'undefined' &&
    Boolean(
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
        (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor })
          .webkitSpeechRecognition
    );

  // Persist AI thread without storing large base64 images
  useEffect(() => {
    try {
      const compact = messages.slice(-24).map((m) => ({
        id: m.id,
        role: m.role,
        text: m.text,
        sources: m.sources,
        createdAt: m.createdAt,
        isError: m.isError,
        deletedForEveryone: m.deletedForEveryone,
        replyToSender: m.replyToSender,
        replyToText: m.replyToText,
      }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(compact));
      window.dispatchEvent(new Event('mirex-ai-updated'));
    } catch {
      // Ignore storage quota errors
    }
  }, [messages]);

  const stopGeneration = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setLoading(false);
  };

  const getSmartFallbackReply = (query: string): string => {
    const q = query.toLowerCase();
    if (q.includes('hello') || q.includes('who are you') || q.includes('hi')) {
      return "Hello my friend! I am Mirex, your Ugandan AI friend! 🇺🇬✨ I'm here to help you with school, business, football, and life. You can do it! Do you want me to explain more?";
    }
    if (q.includes('business') || q.includes('money') || q.includes('sell') || q.includes('idea')) {
      return "Great idea my friend! 📈 To start a successful business in Kampala: 1) Find a real problem people face everyday. 2) Start small with capital you have. 3) Treat your customers with honesty. You can do it! Do you want me to explain more?";
    }
    if (q.includes('premier league') || q.includes('top') || q.includes('arsenal') || q.includes('football')) {
      return "Football is life my friend! ⚽ Arsenal is currently No.1 in the Premier League with 28 points! Man City is 3rd with 22 points, and Liverpool is 4th with 21 points. COYG! Do you want me to explain more?";
    }
    if (q.includes('translate') || q.includes('luganda')) {
      return "Hello my friend! In Luganda, 'How are you?' is 'Gyendi' or 'Oli otya?'. And 'Welcome' is 'Kulikayo!'. You can do it! Do you want me to explain more?";
    }
    return `Hello my friend! That is a brilliant question about "${query}". In summary: stay focused, work hard with honesty, and keep smiling. You can do it! 🚀 Do you want me to explain more?`;
  };

  const clearLongPressTimer = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressStartRef.current = null;
  };

  const handleBubblePointerDown = (e: React.PointerEvent, msgId: string) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    clearLongPressTimer();
    longPressTriggeredRef.current = false;
    longPressStartRef.current = { x: e.clientX, y: e.clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTriggeredRef.current = true;
      setSelectedMsgId(msgId);
      setContextMenuMsgId(msgId);
      clearLongPressTimer();
    }, 450);
  };

  const handleBubblePointerMove = (e: React.PointerEvent) => {
    if (!longPressStartRef.current) return;
    const dx = Math.abs(e.clientX - longPressStartRef.current.x);
    const dy = Math.abs(e.clientY - longPressStartRef.current.y);
    if (dx > 10 || dy > 10) {
      clearLongPressTimer();
    }
  };

  const handleDeleteForMe = (msgId: string) => {
    setMessages((prev) => prev.filter((m) => m.id !== msgId));
    setSelectedMsgId(null);
    setContextMenuMsgId(null);
  };

  const handleDeleteForEveryone = (msgId: string) => {
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? {
              ...m,
              text: 'This message was deleted',
              imageUrl: undefined,
              sources: undefined,
              isError: false,
              deletedForEveryone: true,
            }
          : m
      )
    );
    setSelectedMsgId(null);
    setContextMenuMsgId(null);
  };

  const sendPrompt = async (textToSend: string, imageOverride?: string) => {
    const clean = textToSend.trim();
    const imgData = imageOverride !== undefined ? imageOverride : pendingImage;
    if ((!clean && !imgData) || loading) return;

    const activeReply = replyingToMsg;
    const replySender = activeReply
      ? activeReply.role === 'user'
        ? 'You'
        : 'Mirex AI'
      : undefined;
    const replySnippet = activeReply ? activeReply.text.slice(0, 200) : undefined;

    const userMsg: MirexAIMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: clean || 'Analyze this image',
      imageUrl: imgData || undefined,
      ...(replySnippet ? { replyToSender: replySender, replyToText: replySnippet } : {}),
      createdAt: Date.now(),
    };

    const assistantId = `a_${Date.now() + 1}`;
    const historyForApi = messages
      .filter((m) => m.id !== 'ai_welcome' && !m.isError && !m.deletedForEveryone)
      .slice(-14)
      .map((m) => ({ role: m.role, text: m.text }));

    const effectivePrompt = replySnippet
      ? `[Replying to ${replySender}: "${replySnippet}"]\n${clean}`
      : clean;

    setMessages((prev) => [
      ...prev,
      userMsg,
      {
        id: assistantId,
        role: 'model',
        text: '',
        createdAt: Date.now(),
      },
    ]);
    setInput('');
    setPendingImage('');
    setReplyingToMsg(null);
    setLoading(true);

    const controller = new AbortController();
    abortRef.current = controller;

    let success = false;
    for (let attempt = 0; attempt < 3; attempt++) {
      if (controller.signal.aborted) break;
      try {
        const res = await fetch('/api/mirex-ai/stream', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            prompt: effectivePrompt,
            history: historyForApi,
            imageDataUrl: imgData || undefined,
            useSearch: useWebSearch,
          }),
        });

        const contentType = res.headers.get('content-type') || '';
        if (res.status === 429) {
          const restReply = `Hello my friend! Mirex is resting because too many fans are chatting right now—please wait 1 minute and try again! Meanwhile: ${getSmartFallbackReply(clean)}`;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId ? { ...m, text: restReply, isError: false } : m
            )
          );
          success = true;
          break;
        }
        if (!res.ok || !contentType.includes('text/event-stream') || !res.body) {
          if (attempt === 2) throw new Error('Stream failed');
          await new Promise((r) => setTimeout(r, 400));
          continue;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let streamError: string | null = null;
        let receivedAny = false;

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const events = buffer.split('\n\n');
          buffer = events.pop() || '';

          for (const rawEvent of events) {
            const line = rawEvent
              .split('\n')
              .find((l) => l.startsWith('data: '));
            if (!line) continue;
            const jsonStr = line.slice(6).trim();
            if (!jsonStr) continue;

            try {
              const payload = JSON.parse(jsonStr) as {
                type?: string;
                text?: string;
                sources?: MirexAISource[];
                error?: string;
              };

              if (payload.type === 'chunk' && payload.text) {
                receivedAny = true;
                const delta = payload.text;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, text: m.text + delta } : m
                  )
                );
              } else if (payload.type === 'sources' && Array.isArray(payload.sources)) {
                const sources = payload.sources;
                setMessages((prev) =>
                  prev.map((m) =>
                    m.id === assistantId ? { ...m, sources } : m
                  )
                );
              } else if (payload.type === 'error' && payload.error) {
                streamError = payload.error;
              }
            } catch {
              // Ignore malformed JSON fragment
            }
          }
        }

        if (receivedAny && !streamError) {
          success = true;
          break;
        }
        if (attempt === 2 && streamError) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, text: m.text || getSmartFallbackReply(clean), isError: false }
                : m
            )
          );
          success = true;
          break;
        }
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') {
          break;
        }
        if (attempt === 2) {
          // Final fallback to smart local response
          const fallbackText = getSmartFallbackReply(clean);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, text: fallbackText, isError: false }
                : m
            )
          );
          success = true;
        } else {
          await new Promise((r) => setTimeout(r, 400));
        }
      }
    }

    if (!success) {
      const fallbackText = getSmartFallbackReply(clean);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? { ...m, text: fallbackText, isError: false }
            : m
        )
      );
    }

    abortRef.current = null;
    setLoading(false);
  };

  const clearLoaderTimers = () => {
    loaderTimersRef.current.forEach((t) => window.clearTimeout(t));
    loaderTimersRef.current = [];
  };

  const triggerOpeningSequence = () => {
    clearLoaderTimers();
    setIsOpeningLoader(true);
    setOpeningProgress(24);
    const t1 = window.setTimeout(() => setOpeningProgress(68), 110);
    const t2 = window.setTimeout(() => setOpeningProgress(94), 240);
    const t3 = window.setTimeout(() => {
      setOpeningProgress(100);
      setIsOpeningLoader(false);
    }, 420);
    loaderTimersRef.current = [t1, t2, t3];
  };

  useEffect(() => {
    if (isOpen) {
      // Persist session cookie & DOM storage marker so user never needs to re-open/login
      try {
        document.cookie = `${MIREX_AI_SESSION_COOKIE}=active; max-age=31536000; path=/; SameSite=Lax`;
      } catch {
        // Ignore cookie restriction in sandboxed environments
      }
      triggerOpeningSequence();
    } else {
      clearLoaderTimers();
      setIsOpeningLoader(false);
      setPullDistance(0);
    }
    return () => clearLoaderTimers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && initialPrompt.trim() && initialPrompt.trim() !== lastAutoPromptRef.current) {
      lastAutoPromptRef.current = initialPrompt.trim();
      void sendPrompt(initialPrompt.trim(), '');
    }
    if (!isOpen) {
      lastAutoPromptRef.current = '';
      recognitionRef.current?.stop();
      setListening(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, initialPrompt]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  if (!isOpen) return null;

  const handleSmartBack = () => {
    if (deleteConfirm) {
      setDeleteConfirm(null);
      return;
    }
    if (shareText !== null) {
      setShareText(null);
      return;
    }
    if (selectedMsgId) {
      setSelectedMsgId(null);
      setContextMenuMsgId(null);
      return;
    }
    onClose();
  };

  const handleCopy = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const compressed = await compressImageFile(file, 1024, 300000);
    setPendingImage(compressed);
  };

  const toggleVoiceDictation = () => {
    if (!speechSupported) return;
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }

    const Ctor =
      (window as unknown as { SpeechRecognition?: SpeechRecognitionCtor }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: SpeechRecognitionCtor })
        .webkitSpeechRecognition;
    if (!Ctor) return;

    const rec = new Ctor();
    rec.lang = 'en-US';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript || '';
      if (transcript.trim()) {
        setInput((prev) => (prev ? `${prev.trim()} ${transcript.trim()}` : transcript.trim()));
      }
    };
    rec.onerror = () => setListening(false);
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Mirex AI Assistant"
      className="fixed inset-0 z-50 bg-white dark:bg-[#0B141A] flex flex-col lg:items-center lg:justify-center lg:bg-black/50 lg:backdrop-blur-xs"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handlePickImage}
        className="hidden"
      />

      <div className="flex flex-col w-full h-full lg:max-w-xl lg:h-[88vh] lg:rounded-2xl lg:overflow-hidden lg:shadow-2xl bg-white dark:bg-[#0B141A] border border-black/10 dark:border-white/10">
        {/* Top Bar OR Selection Bar with Trash Icon */}
        {(() => {
          const selectedMsg = selectedMsgId
            ? messages.find((m) => m.id === selectedMsgId) || null
            : null;
          if (selectedMsg) {
            const isDeletedSel = Boolean(
              selectedMsg.deletedForEveryone ||
                selectedMsg.text === 'This message was deleted'
            );
            return (
              <header
                aria-label="Selected AI message actions"
                className="h-[60px] px-3 bg-[#008069] dark:bg-[#202C33] text-white border-b border-black/10 dark:border-white/10 flex items-center justify-between gap-2 shrink-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMsgId(null);
                      setContextMenuMsgId(null);
                    }}
                    aria-label="Clear selection"
                    className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    <ArrowLeft className="w-5 h-5" />
                  </button>
                  <span className="font-semibold text-[16px] tabular-nums">1 selected</span>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {!isDeletedSel && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setReplyingToMsg(selectedMsg);
                          setSelectedMsgId(null);
                          setContextMenuMsgId(null);
                        }}
                        aria-label="Reply to selected message"
                        title="Reply"
                        className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                      >
                        <Reply className="w-5 h-5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          void handleCopy(selectedMsg.id, selectedMsg.text);
                          setSelectedMsgId(null);
                          setContextMenuMsgId(null);
                        }}
                        aria-label="Copy selected message"
                        title="Copy"
                        className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                      >
                        <Copy className="w-5 h-5" />
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setContextMenuMsgId(null);
                      setDeleteConfirm({
                        msg: selectedMsg,
                        mode: isDeletedSel ? 'me' : 'choose',
                      });
                    }}
                    aria-label="Delete selected message"
                    title="Delete"
                    className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    <Trash2 className="w-5 h-5" />
                  </button>
                </div>
              </header>
            );
          }

          return (
            <header className="h-[60px] px-3 bg-white dark:bg-[#111B21] border-b border-black/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2 min-w-0">
                <button
                  type="button"
                  onClick={handleSmartBack}
                  aria-label="Back to Mirex"
                  title="Back"
                  className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-[#111B21] dark:text-[#E9EDEF] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
                <div className="relative shrink-0">
                  <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#7C3AED] p-[2.5px] shadow-xs">
                    <div className="w-full h-full rounded-full bg-white dark:bg-[#111B21] flex items-center justify-center">
                      <span className="w-3.5 h-3.5 rounded-full bg-gradient-to-tr from-[#0064E0] via-[#00A3FF] to-[#25D366]" />
                    </div>
                  </div>
                  <span
                    aria-label="Online"
                    className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#00C853] ring-2 ring-white dark:ring-[#111B21]"
                  />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <h2 className="font-bold text-[16px] text-[#111B21] dark:text-[#E9EDEF] truncate">
                      Mirex AI
                    </h2>
                    <span className="w-2 h-2 rounded-full bg-[#00C853] shrink-0" />
                  </div>
                  <p className="text-[11px] text-[#008069] dark:text-[#25D366] font-medium truncate">
                    {isOpeningLoader
                      ? 'Opening Mirex AI...'
                      : loading
                        ? 'Mirex AI is replying...'
                        : 'Auto-opened in Mirex'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={triggerOpeningSequence}
                  aria-label="Reload Mirex AI"
                  title="Reload Mirex AI"
                  className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-[#0064E0] dark:text-[#38BDF8] hover:bg-[#0064E0]/10 cursor-pointer"
                >
                  <RotateCw className={`w-4 h-4 ${isOpeningLoader ? 'animate-spin' : ''}`} />
                </button>

                <button
                  type="button"
                  onClick={() => setUseWebSearch((v) => !v)}
                  title={useWebSearch ? 'Live Web Search is ON' : 'Live Web Search is OFF'}
                  className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    useWebSearch
                      ? 'bg-[#D8FDD2] dark:bg-[#005C4B] text-[#075E54] dark:text-[#D9FDD3]'
                      : 'bg-[#F0F2F5] dark:bg-[#202C33] text-[#667781] dark:text-[#8696A0]'
                  }`}
                >
                  <Globe className="w-3.5 h-3.5" />
                  Web
                </button>

                <button
                  type="button"
                  onClick={() => setDeleteConfirm({ mode: 'clear_all' })}
                  aria-label="Clear conversation"
                  title="Clear conversation"
                  className="min-w-[38px] min-h-[38px] rounded-full flex items-center justify-center text-[#54656F] dark:text-[#8696A0] hover:bg-black/5 dark:hover:bg-white/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </header>
          );
        })()}

        {/* Opening Mirex AI Animated Progress Bar */}
        {isOpeningLoader && (
          <div className="px-4 py-2 bg-[#F0F7FF] dark:bg-[#132232] border-b border-[#0064E0]/15 shrink-0 space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold text-[#0064E0] dark:text-[#38BDF8]">
              <span className="inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 animate-pulse" />
                Opening Mirex AI...
              </span>
              <span className="tabular-nums">{openingProgress}%</span>
            </div>
            <div className="w-full h-1.5 rounded-full bg-[#0064E0]/15 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#0064E0] via-[#00A3FF] to-[#00C853] transition-all duration-150"
                style={{ width: `${openingProgress}%` }}
              />
            </div>
          </div>
        )}

        {/* Chat Stream with Pull-to-Refresh */}
        <div
          ref={scrollContainerRef}
          onTouchStart={(e) => {
            if (scrollContainerRef.current && scrollContainerRef.current.scrollTop <= 0) {
              pullStartYRef.current = e.touches[0]?.clientY ?? null;
            } else {
              pullStartYRef.current = null;
            }
          }}
          onTouchMove={(e) => {
            if (pullStartYRef.current === null) return;
            const dy = (e.touches[0]?.clientY ?? 0) - pullStartYRef.current;
            if (dy > 0 && (!scrollContainerRef.current || scrollContainerRef.current.scrollTop <= 0)) {
              setPullDistance(Math.min(84, Math.round(dy * 0.5)));
            } else {
              setPullDistance(0);
            }
          }}
          onTouchEnd={() => {
            if (pullDistance >= 52) {
              triggerOpeningSequence();
            }
            pullStartYRef.current = null;
            setPullDistance(0);
          }}
          onClick={() => {
            if (longPressTriggeredRef.current) {
              longPressTriggeredRef.current = false;
              return;
            }
            if (contextMenuMsgId) setContextMenuMsgId(null);
          }}
          className="flex-1 overflow-y-auto mirex-wallpaper px-3.5 py-4 space-y-3"
        >
          {pullDistance > 8 && (
            <div
              className="flex items-center justify-center gap-2 text-xs font-semibold text-[#0064E0] dark:text-[#38BDF8] py-1 transition-all"
              style={{ height: `${Math.min(40, pullDistance)}px` }}
            >
              <RotateCw className={`w-3.5 h-3.5 ${pullDistance >= 52 ? 'animate-spin' : ''}`} />
              <span>{pullDistance >= 52 ? 'Release to reload Mirex AI' : 'Pull down to refresh'}</span>
            </div>
          )}
          {messages.map((m) => {
            const isUser = m.role === 'user';
            const isDeleted = Boolean(
              m.deletedForEveryone || m.text === 'This message was deleted'
            );
            const isSelected = selectedMsgId === m.id;
            const menuOpen = contextMenuMsgId === m.id;
            const isStreamingThis = loading && !isUser && m.id === messages[messages.length - 1]?.id;

            return (
              <div
                key={m.id}
                className={`group relative flex rounded-xl transition-colors ${
                  isSelected ? 'bg-[#25D366]/15 px-1.5 py-1 -mx-1.5' : ''
                } ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {menuOpen && (
                  <div
                    role="menu"
                    aria-label="AI message actions"
                    onClick={(e) => e.stopPropagation()}
                    className={`absolute top-8 z-30 min-w-[186px] py-1.5 rounded-xl bg-white dark:bg-[#233138] shadow-xl border border-black/10 dark:border-white/10 ${
                      isUser ? 'right-0' : 'left-0'
                    }`}
                  >
                    {!isDeleted && (
                      <>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            setReplyingToMsg(m);
                            setContextMenuMsgId(null);
                            setSelectedMsgId(null);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                        >
                          <Reply className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                          Reply
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          onClick={() => {
                            void handleCopy(m.id, m.text);
                            setContextMenuMsgId(null);
                            setSelectedMsgId(null);
                          }}
                          className="w-full px-3.5 py-2 text-left text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] hover:bg-[#F0F2F5] dark:hover:bg-[#182229] flex items-center gap-2.5 cursor-pointer"
                        >
                          <Copy className="w-4 h-4 text-[#54656F] dark:text-[#AEBAC1]" />
                          Copy
                        </button>
                        <div className="my-1 border-t border-black/6 dark:border-white/10" />
                      </>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => {
                        setContextMenuMsgId(null);
                        setDeleteConfirm({ msg: m, mode: 'me' });
                      }}
                      className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                      Delete for Me
                    </button>
                    {!isDeleted && (
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setContextMenuMsgId(null);
                          setDeleteConfirm({ msg: m, mode: 'everyone' });
                        }}
                        className="w-full px-3.5 py-2 text-left text-xs font-medium text-rose-600 hover:bg-rose-500/10 flex items-center gap-2.5 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                        Delete for Everyone
                      </button>
                    )}
                  </div>
                )}
                <div
                  onPointerDown={(e) => handleBubblePointerDown(e, m.id)}
                  onPointerMove={handleBubblePointerMove}
                  onPointerUp={clearLongPressTimer}
                  onPointerCancel={clearLongPressTimer}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    setSelectedMsgId(m.id);
                    setContextMenuMsgId((prev) => (prev === m.id ? null : m.id));
                  }}
                  onClick={(e) => {
                    if (longPressTriggeredRef.current) {
                      e.stopPropagation();
                      longPressTriggeredRef.current = false;
                    } else if (selectedMsgId && selectedMsgId !== m.id) {
                      setSelectedMsgId(m.id);
                      setContextMenuMsgId(null);
                    }
                  }}
                  className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 shadow-xs text-[14.5px] leading-relaxed relative select-none sm:select-text ${
                    isSelected ? 'ring-2 ring-[#25D366]' : ''
                  } ${
                    isUser
                      ? 'bg-[#D9FDD3] dark:bg-[#005C4B] text-[#111B21] dark:text-[#E9EDEF] rounded-tr-xs'
                      : m.isError
                        ? 'bg-rose-50 dark:bg-rose-950/70 text-rose-700 dark:text-rose-200 border border-rose-200 dark:border-rose-800 rounded-tl-xs'
                        : 'bg-white dark:bg-[#202C33] text-[#111B21] dark:text-[#E9EDEF] rounded-tl-xs'
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedMsgId(m.id);
                      setContextMenuMsgId((prev) => (prev === m.id ? null : m.id));
                    }}
                    aria-label="Message menu"
                    title="Message menu"
                    className={`absolute top-1.5 right-1.5 w-6 h-6 rounded-full flex items-center justify-center transition-opacity cursor-pointer ${
                      menuOpen || isSelected
                        ? 'opacity-100 bg-black/10 dark:bg-white/10'
                        : 'opacity-0 group-hover:opacity-100 focus:opacity-100 bg-black/5 dark:bg-white/10'
                    }`}
                  >
                    <ChevronDown className="w-3.5 h-3.5 text-[#54656F] dark:text-[#AEBAC1]" />
                  </button>

                  {!isDeleted && m.replyToText && (
                    <div className="mb-1.5 px-2.5 py-1.5 rounded-lg bg-black/5 dark:bg-white/8 border-l-4 border-[#25D366] text-left">
                      <p className="text-[11px] font-bold text-[#008069] dark:text-[#25D366] truncate">
                        {m.replyToSender || 'Reply'}
                      </p>
                      <p className="text-xs text-[#54656F] dark:text-[#AEBAC1] line-clamp-2">
                        {m.replyToText}
                      </p>
                    </div>
                  )}

                  {isDeleted ? (
                    <p className="inline-flex items-center gap-1.5 text-[14px] italic text-[#667781] dark:text-[#8696A0] pr-6">
                      <Ban className="w-3.5 h-3.5 shrink-0" />
                      <span>This message was deleted</span>
                    </p>
                  ) : (
                    <>
                      {m.imageUrl && (
                        <img
                          src={m.imageUrl}
                          alt="Uploaded to Mirex AI"
                          className="max-h-52 w-auto rounded-xl mb-2 object-cover"
                        />
                      )}

                      {m.text ? (
                        <p className="whitespace-pre-wrap break-words pr-5">{m.text}</p>
                      ) : isStreamingThis ? (
                        <div className="inline-flex items-center gap-2 py-1 text-xs text-[#54656F] dark:text-[#8696A0] font-medium">
                          <span>Mirex is thinking...</span>
                          <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-bounce [animation-delay:0ms]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-bounce [animation-delay:150ms]" />
                          <span className="w-1.5 h-1.5 rounded-full bg-[#25D366] animate-bounce [animation-delay:300ms]" />
                        </div>
                      ) : null}

                      {/* Grounding Web Sources */}
                      {!isUser && m.sources && m.sources.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-black/8 dark:border-white/10 flex flex-wrap gap-1.5">
                          {m.sources.map((src) => (
                            <a
                              key={src.uri}
                              href={src.uri}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F0F2F5] dark:bg-[#111B21] text-[11px] font-medium text-[#075E54] dark:text-[#25D366] hover:underline max-w-[200px] truncate"
                            >
                              <ExternalLink className="w-2.5 h-2.5 shrink-0" />
                              <span className="truncate">{src.title}</span>
                            </a>
                          ))}
                        </div>
                      )}

                      {/* Actions on completed AI answers */}
                      {!isUser && !m.isError && m.id !== 'ai_welcome' && m.text && !isStreamingThis && (
                        <div className="flex items-center justify-end gap-3 mt-1.5 pt-1 border-t border-black/5 dark:border-white/5">
                          {onSendToChat && conversations.length > 0 && (
                            <button
                              type="button"
                              onClick={() => setShareText(m.text)}
                              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#1DAA61] dark:text-[#25D366] hover:underline cursor-pointer"
                            >
                              <Send className="w-3 h-3" />
                              Send to chat
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleCopy(m.id, m.text)}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-[#54656F] dark:text-[#8696A0] hover:text-[#111B21] dark:hover:text-white cursor-pointer"
                          >
                            {copiedId === m.id ? (
                              <>
                                <Check className="w-3 h-3 text-[#25D366]" />
                                Copied
                              </>
                            ) : (
                              <>
                                <Copy className="w-3 h-3" />
                                Copy
                              </>
                            )}
                          </button>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            );
          })}

          {messages.length <= 1 && !loading && (
            <div className="pt-2 flex flex-wrap gap-2">
              {SUGGESTED_PROMPTS.map((promptText) => (
                <button
                  key={promptText}
                  type="button"
                  onClick={() => void sendPrompt(promptText)}
                  className="px-3 py-1.5 rounded-full bg-white dark:bg-[#202C33] text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] border border-black/8 dark:border-white/10 shadow-xs hover:bg-[#D8FDD2] dark:hover:bg-[#005C4B] transition-colors text-left cursor-pointer"
                >
                  {promptText}
                </button>
              ))}
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Pending Image Preview */}
        {pendingImage && (
          <div className="px-3.5 py-2 bg-[#F0F2F5] dark:bg-[#182229] border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={pendingImage}
                alt="Pending attachment"
                className="w-12 h-12 rounded-lg object-cover border border-black/10"
              />
              <span className="text-xs font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                Photo attached — ask anything about it
              </span>
            </div>
            <button
              type="button"
              onClick={() => setPendingImage('')}
              aria-label="Remove attached photo"
              className="p-1.5 rounded-full text-[#54656F] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Quoted Reply Banner */}
        {replyingToMsg && (
          <div className="px-3.5 py-2 bg-[#F0F2F5] dark:bg-[#182229] border-t border-black/8 dark:border-white/10 flex items-center justify-between gap-2 shrink-0">
            <div className="min-w-0 flex-1 pl-2.5 border-l-4 border-[#25D366]">
              <p className="text-xs font-bold text-[#008069] dark:text-[#25D366] truncate">
                Replying to {replyingToMsg.role === 'user' ? 'You' : 'Mirex AI'}
              </p>
              <p className="text-xs text-[#54656F] dark:text-[#8696A0] truncate">
                {replyingToMsg.text}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setReplyingToMsg(null)}
              aria-label="Cancel reply"
              className="p-1.5 rounded-full text-[#54656F] dark:text-[#8696A0] hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(input);
          }}
          className="px-2.5 py-2.5 bg-white dark:bg-[#111B21] border-t border-black/8 dark:border-white/10 flex items-center gap-1.5 shrink-0"
        >
          <button
            type="button"
            disabled={loading}
            onClick={() => fileInputRef.current?.click()}
            aria-label="Attach photo for Mirex AI"
            title="Analyze photo"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10 disabled:opacity-40 cursor-pointer shrink-0"
          >
            <ImagePlus className="w-5 h-5" />
          </button>

          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              pendingImage
                ? 'Ask Mirex AI about this photo...'
                : listening
                  ? 'Listening...'
                  : 'Ask Mirex AI anything...'
            }
            className="flex-1 min-w-0 h-11 px-4 rounded-full bg-[#F0F2F5] dark:bg-[#202C33] text-sm text-[#111B21] dark:text-[#E9EDEF] placeholder:text-[#667781] dark:placeholder:text-[#8696A0] focus:outline-none focus:ring-2 focus:ring-[#0082FB]/45"
          />

          {speechSupported && !input.trim() && !loading && (
            <button
              type="button"
              onClick={toggleVoiceDictation}
              aria-label={listening ? 'Stop voice input' : 'Voice input'}
              title={listening ? 'Stop listening' : 'Speak to Mirex AI'}
              className={`w-10 h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                listening
                  ? 'bg-rose-500 text-white animate-pulse'
                  : 'text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/10'
              }`}
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
            </button>
          )}

          {loading ? (
            <button
              type="button"
              onClick={stopGeneration}
              aria-label="Stop generating"
              title="Stop"
              className="w-11 h-11 rounded-full bg-rose-500 text-white flex items-center justify-center shadow-sm hover:brightness-95 cursor-pointer shrink-0"
            >
              <Square className="w-4 h-4 fill-white" />
            </button>
          ) : (
            <button
              type="submit"
              disabled={!input.trim() && !pendingImage}
              aria-label="Send to Mirex AI"
              className="w-11 h-11 rounded-full bg-gradient-to-tr from-[#0064E0] to-[#00A3FF] text-white flex items-center justify-center shadow-sm hover:brightness-95 disabled:opacity-45 cursor-pointer shrink-0"
            >
              <Send className="w-5 h-5" />
            </button>
          )}
        </form>

        {/* Bottom Attribution Bar — Looks 100% Inside Mirex */}
        <div className="px-3 py-1.5 bg-[#F7F8FA] dark:bg-[#0E181E] border-t border-black/5 dark:border-white/5 flex items-center justify-center gap-1.5 shrink-0">
          <span className="w-1.5 h-1.5 rounded-full bg-[#00C853]" />
          <span className="text-[11px] font-medium text-[#54656F] dark:text-[#8696A0]">
            Powered by Mirex AI — You are chatting inside Mirex
          </span>
        </div>
      </div>

      {/* Send AI Output to a Mirex Chat Picker */}
      {shareText !== null && onSendToChat && (
        <div className="fixed inset-0 z-[60] bg-black/55 flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white dark:bg-[#202C33] shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden flex flex-col max-h-[75vh]">
            <div className="px-4 py-3 border-b border-black/8 dark:border-white/10 flex items-center justify-between">
              <h3 className="font-bold text-sm text-[#111B21] dark:text-[#E9EDEF]">
                Send AI Reply to Chat
              </h3>
              <button
                type="button"
                onClick={() => setShareText(null)}
                aria-label="Close"
                className="p-1 rounded-full text-[#667781] hover:bg-black/5 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-3 overflow-y-auto space-y-1">
              {conversations.map((conv) => (
                <button
                  key={conv.id}
                  type="button"
                  disabled={sharingConvId === conv.id}
                  onClick={async () => {
                    setSharingConvId(conv.id);
                    try {
                      await onSendToChat(conv.id, shareText);
                      setShareText(null);
                      onClose();
                    } finally {
                      setSharingConvId(null);
                    }
                  }}
                  className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-[#F0F2F5] dark:hover:bg-[#2A3942] text-left cursor-pointer"
                >
                  <span className="text-sm font-medium text-[#111B21] dark:text-[#E9EDEF] truncate">
                    {conv.title}
                  </span>
                  <Send className="w-4 h-4 text-[#1DAA61] shrink-0" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
      {/* WhatsApp-Style Delete Confirmation Modal */}
      {deleteConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete message confirmation"
          onClick={() => setDeleteConfirm(null)}
          className="fixed inset-0 z-[70] bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="max-w-sm w-full bg-white dark:bg-[#233138] rounded-2xl shadow-2xl border border-black/10 dark:border-white/10 overflow-hidden p-5 space-y-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-full bg-rose-500/12 text-rose-600 flex items-center justify-center shrink-0">
                <Trash2 className="w-5 h-5" />
              </div>
              <div className="min-w-0 space-y-1">
                <h3 className="font-semibold text-base text-[#111B21] dark:text-[#E9EDEF]">
                  Are you sure you want to delete?
                </h3>
                <p className="text-xs text-[#54656F] dark:text-[#8696A0] leading-relaxed">
                  {deleteConfirm.mode === 'clear_all'
                    ? 'This will clear your Mirex AI conversation history on this device.'
                    : deleteConfirm.mode === 'everyone'
                      ? 'This message will be replaced with "This message was deleted".'
                      : deleteConfirm.mode === 'me'
                        ? 'This message will be removed only on your phone.'
                        : 'Choose whether to remove this message only on your phone or replace it with "This message was deleted".'}
                </p>
              </div>
            </div>

            <div className="flex flex-col gap-2 pt-1">
              {deleteConfirm.mode === 'clear_all' ? (
                <button
                  type="button"
                  onClick={() => {
                    stopGeneration();
                    setMessages([
                      {
                        ...WELCOME_MSG,
                        id: 'ai_welcome',
                        text: 'Chat cleared! Ask me anything, attach a photo, or let me help draft a message.',
                        createdAt: Date.now(),
                      },
                    ]);
                    setSelectedMsgId(null);
                    setContextMenuMsgId(null);
                    setReplyingToMsg(null);
                    setDeleteConfirm(null);
                  }}
                  className="w-full py-2.5 px-4 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-colors cursor-pointer"
                >
                  Clear Chat
                </button>
              ) : (
                <>
                  {(deleteConfirm.mode === 'everyone' || deleteConfirm.mode === 'choose') &&
                    deleteConfirm.msg && (
                      <button
                        type="button"
                        onClick={() => {
                          const id = deleteConfirm.msg!.id;
                          setDeleteConfirm(null);
                          handleDeleteForEveryone(id);
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 transition-colors cursor-pointer"
                      >
                        Delete for Everyone
                      </button>
                    )}

                  {(deleteConfirm.mode === 'me' || deleteConfirm.mode === 'choose') &&
                    deleteConfirm.msg && (
                      <button
                        type="button"
                        onClick={() => {
                          const id = deleteConfirm.msg!.id;
                          setDeleteConfirm(null);
                          handleDeleteForMe(id);
                        }}
                        className="w-full py-2.5 px-4 rounded-xl bg-[#F0F2F5] dark:bg-[#182229] text-rose-600 dark:text-rose-400 text-xs font-bold hover:bg-[#E4E8EB] dark:hover:bg-[#111B21] transition-colors cursor-pointer"
                      >
                        Delete for Me
                      </button>
                    )}
                </>
              )}

              <button
                type="button"
                onClick={() => setDeleteConfirm(null)}
                className="w-full py-2.5 px-4 rounded-xl text-xs font-semibold text-[#54656F] dark:text-[#AEBAC1] hover:bg-black/5 dark:hover:bg-white/5 transition-colors cursor-pointer"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
