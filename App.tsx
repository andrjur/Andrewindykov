import React, { useState, useCallback, useMemo, useEffect, useRef } from 'react';
import MonologueScreen from './components/MonologueScreen';
import LoadingScreen from './components/LoadingScreen';
import ResultScreen from './components/ResultScreen';
import { AnalysisResult, RankedTim, TypingSession, ChatMessage } from './types';
import { analyzeMonologue } from './services/geminiService';
import { TIM_DEFINITIONS } from './constants';
import { CogIcon } from './components/Icons';
import { Plus, Trash2, Edit3, Check, User, AlertTriangle } from 'lucide-react';

type Screen = 'monologue' | 'loading' | 'result';

const DICHOTOMY_COEFFICIENTS: { [key: string]: number } = {
    'Статика / Динамика': 2,
    'Интуиция / Сенсорика': 2,
    'Логика / Этика': 2,
    'Рациональность / Иррациональность': 0.5,
    'Квадра': 1,
};

const loadSettings = () => {
  if (typeof window === 'undefined') return {
    activeProvider: 'gemini',
    geminiKey: '',
    deepseekKey: '',
    qwenKey: '',
    mistralKey: '',
    groqKey: '',
    chatgptKey: '',
    minimaxKey: '',
    geminiModel: 'gemini-3.5-flash',
    deepseekModel: 'deepseek-chat',
    qwenModel: 'qwen-plus',
    mistralModel: 'mistral-large-latest',
    groqModel: 'llama-3.3-70b-versatile',
    chatgptModel: 'gpt-4o-mini',
    minimaxModel: 'abab6.5g-chat',
    geminiBaseUrl: '',
    deepseekBaseUrl: 'https://api.deepseek.com/v1',
    qwenBaseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    mistralBaseUrl: 'https://api.mistral.ai/v1',
    groqBaseUrl: 'https://api.groq.com/openai/v1',
    chatgptBaseUrl: 'https://api.openai.com/v1',
    minimaxBaseUrl: 'https://api.minimax.chat/v1',
  };

  return {
    activeProvider: localStorage.getItem('ACTIVE_PROVIDER') || 'gemini',
    geminiKey: localStorage.getItem('GEMINI_API_KEY') || '',
    deepseekKey: localStorage.getItem('DEEPSEEK_API_KEY') || '',
    qwenKey: localStorage.getItem('QWEN_API_KEY') || '',
    mistralKey: localStorage.getItem('MISTRAL_API_KEY') || '',
    groqKey: localStorage.getItem('GROQ_API_KEY') || '',
    chatgptKey: localStorage.getItem('CHATGPT_API_KEY') || '',
    minimaxKey: localStorage.getItem('MINIMAX_API_KEY') || '',
    geminiModel: localStorage.getItem('GEMINI_MODEL') || 'gemini-3.5-flash',
    deepseekModel: localStorage.getItem('DEEPSEEK_MODEL') || 'deepseek-chat',
    qwenModel: localStorage.getItem('QWEN_MODEL') || 'qwen-plus',
    mistralModel: localStorage.getItem('MISTRAL_MODEL') || 'mistral-large-latest',
    groqModel: localStorage.getItem('GROQ_MODEL') || 'llama-3.3-70b-versatile',
    chatgptModel: localStorage.getItem('CHATGPT_MODEL') || 'gpt-4o-mini',
    minimaxModel: localStorage.getItem('MINIMAX_MODEL') || 'abab6.5g-chat',
    geminiBaseUrl: localStorage.getItem('GEMINI_BASE_URL') || '',
    deepseekBaseUrl: localStorage.getItem('DEEPSEEK_BASE_URL') || 'https://api.deepseek.com/v1',
    qwenBaseUrl: localStorage.getItem('QWEN_BASE_URL') || 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    mistralBaseUrl: localStorage.getItem('MISTRAL_BASE_URL') || 'https://api.mistral.ai/v1',
    groqBaseUrl: localStorage.getItem('GROQ_BASE_URL') || 'https://api.groq.com/openai/v1',
    chatgptBaseUrl: localStorage.getItem('CHATGPT_BASE_URL') || 'https://api.openai.com/v1',
    minimaxBaseUrl: localStorage.getItem('MINIMAX_BASE_URL') || 'https://api.minimax.chat/v1',
  };
};

const App: React.FC = () => {
  // Parallel Sessions - Load from localStorage initially to prevent F5 resets
  const initialSessions = (() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('SOCIONICS_PARALLEL_SESSIONS_v1');
      if (saved) {
        try {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        } catch (e) {
          console.error('Failed to parse sessions from localStorage', e);
        }
      }
    }
    return [{
      id: 'session-default',
      name: 'Участник 1',
      screen: 'monologue',
      monologue: '',
      analysisResult: null,
      lockedDichotomies: {},
      lockedPsychosophy: {},
      selectedTimAbbreviation: null,
      chatHistory: []
    }];
  })();

  const initialActiveSessionId = (() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('SOCIONICS_ACTIVE_SESSION_ID_v1');
      if (saved && initialSessions.some(s => s.id === saved)) {
        return saved;
      }
    }
    return initialSessions[0]?.id || 'session-default';
  })();

  const activeSession = initialSessions.find(s => s.id === initialActiveSessionId) || initialSessions[0];

  const [screen, setScreen] = useState<Screen>(activeSession.screen || 'monologue');
  const [analysisResult, setAnalysisResult] = useState<AnalysisResult | null>(activeSession.analysisResult || null);
  const [monologue, setMonologue] = useState(activeSession.monologue || '');
  const [error, setError] = useState<string | null>(null);
  const [lockedDichotomies, setLockedDichotomies] = useState<Record<string, string>>(activeSession.lockedDichotomies || {});
  const [lockedPsychosophy, setLockedPsychosophy] = useState<Record<string, any>>(activeSession.lockedPsychosophy || {});
  const [selectedTimAbbreviation, setSelectedTimAbbreviation] = useState<string | null>(activeSession.selectedTimAbbreviation || null);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>(activeSession.chatHistory || []);

  const [sessions, setSessions] = useState<TypingSession[]>(initialSessions);
  const [activeSessionId, setActiveSessionId] = useState<string>(initialActiveSessionId);

  const isSwitchingRef = useRef(false);

  // Save sessions to localStorage whenever the sessions list changes
  useEffect(() => {
    localStorage.setItem('SOCIONICS_PARALLEL_SESSIONS_v1', JSON.stringify(sessions));
  }, [sessions]);

  // Sync current active session states into the sessions array
  useEffect(() => {
    if (isSwitchingRef.current) return;

    setSessions(prev => {
      const idx = prev.findIndex(s => s.id === activeSessionId);
      if (idx === -1) return prev;
      const current = prev[idx];
      // Only update if there is an actual difference to avoid rendering loops
      if (
        current.screen === screen &&
        current.monologue === monologue &&
        current.analysisResult === analysisResult &&
        JSON.stringify(current.lockedDichotomies) === JSON.stringify(lockedDichotomies) &&
        JSON.stringify(current.lockedPsychosophy) === JSON.stringify(lockedPsychosophy) &&
        current.selectedTimAbbreviation === selectedTimAbbreviation &&
        JSON.stringify(current.chatHistory) === JSON.stringify(chatHistory)
      ) {
        return prev;
      }
      const updated = [...prev];
      updated[idx] = {
        ...current,
        screen,
        monologue,
        analysisResult,
        lockedDichotomies,
        lockedPsychosophy,
        selectedTimAbbreviation,
        chatHistory
      };
      return updated;
    });
  }, [screen, monologue, analysisResult, lockedDichotomies, lockedPsychosophy, selectedTimAbbreviation, chatHistory, activeSessionId]);

  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [editingSessionId, setEditingSessionId] = useState<string | null>(null);
  const [sessionToDeleteId, setSessionToDeleteId] = useState<string | null>(null);
  const [settingsConfig, setSettingsConfig] = useState(loadSettings);
  const [activeSettingsTab, setActiveSettingsTab] = useState<'gemini' | 'deepseek' | 'qwen' | 'mistral' | 'groq' | 'chatgpt' | 'minimax'>('gemini');
  const [showFreeKeysGuide, setShowFreeKeysGuide] = useState(false);

  // Temporary local state for settings form before saving
  const [tempConfig, setTempConfig] = useState(settingsConfig);

  // Sync tempConfig when modal opens
  useEffect(() => {
    if (isSettingsOpen) {
      const current = loadSettings();
      setSettingsConfig(current);
      setTempConfig(current);
      setActiveSettingsTab(current.activeProvider as any);
    }
  }, [isSettingsOpen]);

  const handleSaveSettings = (config: typeof tempConfig) => {
    localStorage.setItem('ACTIVE_PROVIDER', config.activeProvider);
    localStorage.setItem('GEMINI_API_KEY', config.geminiKey);
    localStorage.setItem('DEEPSEEK_API_KEY', config.deepseekKey);
    localStorage.setItem('QWEN_API_KEY', config.qwenKey);
    localStorage.setItem('MISTRAL_API_KEY', config.mistralKey);
    localStorage.setItem('GROQ_API_KEY', config.groqKey);
    localStorage.setItem('CHATGPT_API_KEY', config.chatgptKey);
    localStorage.setItem('MINIMAX_API_KEY', config.minimaxKey);
    
    localStorage.setItem('GEMINI_MODEL', config.geminiModel);
    localStorage.setItem('DEEPSEEK_MODEL', config.deepseekModel);
    localStorage.setItem('QWEN_MODEL', config.qwenModel);
    localStorage.setItem('MISTRAL_MODEL', config.mistralModel);
    localStorage.setItem('GROQ_MODEL', config.groqModel);
    localStorage.setItem('CHATGPT_MODEL', config.chatgptModel);
    localStorage.setItem('MINIMAX_MODEL', config.minimaxModel);
    
    localStorage.setItem('GEMINI_BASE_URL', config.geminiBaseUrl);
    localStorage.setItem('DEEPSEEK_BASE_URL', config.deepseekBaseUrl);
    localStorage.setItem('QWEN_BASE_URL', config.qwenBaseUrl);
    localStorage.setItem('MISTRAL_BASE_URL', config.mistralBaseUrl);
    localStorage.setItem('GROQ_BASE_URL', config.groqBaseUrl);
    localStorage.setItem('CHATGPT_BASE_URL', config.chatgptBaseUrl);
    localStorage.setItem('MINIMAX_BASE_URL', config.minimaxBaseUrl);
    
    setSettingsConfig(config);
    setIsSettingsOpen(false);
  };

  const handleAnalysisComplete = useCallback(async (text: string) => {
    setMonologue(text);
    setScreen('loading');
    setError(null);
    try {
      const result = await analyzeMonologue(text, lockedDichotomies, undefined, lockedPsychosophy);
      setAnalysisResult(result);
      setScreen('result');
    } catch (e: any) {
      setError(e.message || 'Произошла неизвестная ошибка.');
      setScreen('monologue');
    }
  }, [lockedDichotomies, lockedPsychosophy]);
  
  const handleRestart = () => {
    setScreen('monologue');
    setAnalysisResult(null);
    setError(null);
    setMonologue('');
    setLockedDichotomies({});
    setLockedPsychosophy({});
    setSelectedTimAbbreviation(null);
    setChatHistory([]);
  };

  // Parallel Sessions helper functions
  const handleSwitchSession = (id: string) => {
    if (id === activeSessionId) return;

    // First save the state of current active session
    setSessions(prev => prev.map(s => {
      if (s.id === activeSessionId) {
        return {
          ...s,
          screen,
          monologue,
          analysisResult,
          lockedDichotomies,
          lockedPsychosophy,
          selectedTimAbbreviation,
          chatHistory
        };
      }
      return s;
    }));

    // Find target and load its state
    const target = sessions.find(s => s.id === id);
    if (target) {
      isSwitchingRef.current = true;
      setActiveSessionId(id);
      setScreen(target.screen);
      setMonologue(target.monologue || '');
      setAnalysisResult(target.analysisResult || null);
      setLockedDichotomies(target.lockedDichotomies || {});
      setLockedPsychosophy(target.lockedPsychosophy || {});
      setSelectedTimAbbreviation(target.selectedTimAbbreviation || null);
      setChatHistory(target.chatHistory || []);
      localStorage.setItem('SOCIONICS_ACTIVE_SESSION_ID_v1', id);

      setTimeout(() => {
        isSwitchingRef.current = false;
      }, 0);
    }
  };

  const handleAddSession = () => {
    // Generate a beautiful default name using next available number
    const nextNum = sessions.length + 1;
    const newId = `session-${Date.now()}`;
    const newSession: TypingSession = {
      id: newId,
      name: `Участник ${nextNum}`,
      screen: 'monologue',
      monologue: '',
      analysisResult: null,
      lockedDichotomies: {},
      lockedPsychosophy: {},
      selectedTimAbbreviation: null,
      chatHistory: []
    };

    isSwitchingRef.current = true;

    // Save current active session state first
    setSessions(prev => {
      const updated = prev.map(s => {
        if (s.id === activeSessionId) {
          return {
            ...s,
            screen,
            monologue,
            analysisResult,
            lockedDichotomies,
            lockedPsychosophy,
            selectedTimAbbreviation,
            chatHistory
          };
        }
        return s;
      });
      return [...updated, newSession];
    });

    setActiveSessionId(newId);
    setScreen('monologue');
    setMonologue('');
    setAnalysisResult(null);
    setLockedDichotomies({});
    setLockedPsychosophy({});
    setSelectedTimAbbreviation(null);
    setChatHistory([]);
    localStorage.setItem('SOCIONICS_ACTIVE_SESSION_ID_v1', newId);

    setTimeout(() => {
      isSwitchingRef.current = false;
    }, 0);
  };

  const handleRenameSession = (id: string, newName: string) => {
    if (!newName.trim()) return;
    setSessions(prev => prev.map(s => s.id === id ? { ...s, name: newName } : s));
  };

  const handleDeleteSession = (id: string) => {
    if (sessions.length <= 1) {
      // If it's the last session, just reset it
      handleRestart();
      return;
    }
    const idx = sessions.findIndex(s => s.id === id);
    const updated = sessions.filter(s => s.id !== id);

    isSwitchingRef.current = true;
    setSessions(updated);

    if (activeSessionId === id) {
      const nextActive = updated[Math.max(0, idx - 1)];
      setActiveSessionId(nextActive.id);
      setScreen(nextActive.screen);
      setMonologue(nextActive.monologue || '');
      setAnalysisResult(nextActive.analysisResult || null);
      setLockedDichotomies(nextActive.lockedDichotomies || {});
      setLockedPsychosophy(nextActive.lockedPsychosophy || {});
      setSelectedTimAbbreviation(nextActive.selectedTimAbbreviation || null);
      setChatHistory(nextActive.chatHistory || []);
      localStorage.setItem('SOCIONICS_ACTIVE_SESSION_ID_v1', nextActive.id);
    }

    setTimeout(() => {
      isSwitchingRef.current = false;
    }, 0);
  };
  
  const handleReanalyze = useCallback(async (chatHistory?: ChatMessage[], lockedPsych?: Record<string, any>) => {
    if (!monologue) return;
    setScreen('loading');
    setError(null);
    try {
      const result = await analyzeMonologue(monologue, lockedDichotomies, chatHistory, lockedPsych || lockedPsychosophy);
      setAnalysisResult(result);
      setScreen('result');
    } catch (e: any) {
      setError(e.message || 'Произошла неизвестная ошибка.');
      setScreen('result');
    }
  }, [monologue, lockedDichotomies, lockedPsychosophy]);

  const handleDichotomyChange = (name: string, newResult: string) => {
    setAnalysisResult(prev => {
        if (!prev) return null;
        const newDichotomies = prev.dichotomies.map(d => 
            d.name === name ? { ...d, result: newResult } : d
        );
        return { ...prev, dichotomies: newDichotomies };
    });
  };

  const handleLockDichotomy = (name: string, result: string) => {
    setLockedDichotomies(prev => {
        const newLocked = { ...prev };
        if (newLocked[name]) {
            delete newLocked[name];
        } else {
            newLocked[name] = result;
        }
        return newLocked;
    });
  };

  const rankedTims: RankedTim[] = useMemo(() => {
    if (!analysisResult || !analysisResult.dichotomies || analysisResult.dichotomies.length < 16) return [];

    const analysisMap = new Map<string, { result: string; confidence: number }>(
      analysisResult.dichotomies.map(d => [d.name, { result: d.result, confidence: d.confidence }])
    );

    const scores = Object.entries(TIM_DEFINITIONS).map(([abbreviation, definition]) => {
      let score = 0;
      Object.entries(definition).forEach(([key, value]) => {
        if (key !== 'name' && key !== 'description' && analysisMap.has(key)) {
            const analysis = analysisMap.get(key)!;
            if (analysis.result === value) {
                const coefficient = DICHOTOMY_COEFFICIENTS[key] || 1;
                score += analysis.confidence * coefficient;
            }
        }
      });
      return { abbreviation, name: definition.name, score: score, probability: 0 };
    });

    scores.sort((a, b) => b.score - a.score);
    
    const top4 = scores.slice(0, 4);
    const maxScore = top4.length > 0 ? top4[0].score : 1;

    return top4.map(t => ({
        ...t,
        probability: maxScore > 0 ? Math.min(99, Math.round((t.score / maxScore) * 100)) : 0
    }));
  }, [analysisResult]);
  
  useEffect(() => {
    if (rankedTims.length > 0 && !selectedTimAbbreviation) {
        setSelectedTimAbbreviation(rankedTims[0].abbreviation);
    }
    if (selectedTimAbbreviation && rankedTims.length > 0 && !rankedTims.find(t => t.abbreviation === selectedTimAbbreviation)) {
        setSelectedTimAbbreviation(rankedTims[0].abbreviation);
    }
  }, [rankedTims, selectedTimAbbreviation]);

  const renderContent = () => {
    switch (screen) {
      case 'loading':
        return <LoadingScreen />;
      case 'result':
        if (!analysisResult || !analysisResult.dichotomies || rankedTims.length === 0 || !selectedTimAbbreviation) {
             return <MonologueScreen onComplete={handleAnalysisComplete} initialMonologue={monologue} error="Произошла ошибка при отображении результатов. Недостаточно данных для анализа." />;
        }
        return (
          <ResultScreen
            result={analysisResult}
            rankedTims={rankedTims}
            selectedTimAbbreviation={selectedTimAbbreviation}
            onSelectTim={setSelectedTimAbbreviation}
            monologue={monologue}
            lockedDichotomies={lockedDichotomies}
            lockedPsychosophy={lockedPsychosophy}
            setLockedPsychosophy={setLockedPsychosophy}
            onRestart={handleRestart}
            onReanalyze={handleReanalyze}
            onDichotomyChange={handleDichotomyChange}
            onLockDichotomy={handleLockDichotomy}
            chatHistory={chatHistory}
            setChatHistory={setChatHistory}
            sessionName={sessions.find(s => s.id === activeSessionId)?.name || 'Участник'}
          />
        );
      case 'monologue':
      default:
        return <MonologueScreen onComplete={handleAnalysisComplete} initialMonologue={monologue} error={error} />;
    }
  };

  // Compute status for header
  const activeProvider = settingsConfig.activeProvider;
  let isConfigured = false;
  let configType: 'local' | 'env' | 'none' = 'none';

  if (activeProvider === 'gemini') {
    const hasLocal = !!settingsConfig.geminiKey;
    const envKey = process.env.API_KEY || process.env.GEMINI_API_KEY;
    const hasEnv = !!(envKey && envKey !== 'undefined' && envKey !== 'null');
    isConfigured = hasLocal || hasEnv;
    configType = hasLocal ? 'local' : hasEnv ? 'env' : 'none';
  } else {
    const key = settingsConfig[`${activeProvider}Key` as keyof typeof settingsConfig];
    isConfigured = !!key;
    configType = isConfigured ? 'local' : 'none';
  }

  const providerNames: Record<string, string> = {
    gemini: 'Google Gemini',
    deepseek: 'DeepSeek',
    qwen: 'Alibaba Qwen',
    mistral: 'Mistral AI',
    groq: 'Groq LPU',
    chatgpt: 'ChatGPT OpenAI',
    minimax: 'MiniMax (Xiaomi)',
  };

  return (
    <div className="bg-brand-bg min-h-screen text-brand-text flex flex-col items-center justify-start p-4 relative w-full font-sans">
      {/* Top Bar with Settings and Status */}
      <header className="w-full max-w-7xl mx-auto flex flex-col sm:flex-row justify-between items-center py-4 mb-6 border-b border-brand-primary/10 gap-4">
        <div className="flex items-center gap-4">
          <div className="logo font-serif text-2xl font-bold text-brand-primary">НейроИндыков</div>
          <div className="hidden md:flex items-center gap-1.5 text-xs text-brand-text-secondary border-l border-brand-primary/20 pl-4 font-medium uppercase tracking-wider">
            <span>Разум</span>
            <span className="text-brand-primary">•</span>
            <span>Нейронаука</span>
            <span className="text-brand-primary">•</span>
            <span>ИИ</span>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row items-center gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-brand-text-secondary uppercase tracking-wider">Активный ИИ:</span>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-bold bg-brand-primary/10 text-brand-primary border border-brand-primary/20 shadow-sm uppercase font-mono">
              {providerNames[activeProvider] || activeProvider}
            </span>
            <span className="text-xs font-semibold text-brand-text-secondary uppercase tracking-wider ml-1">Статус:</span>
            {configType === 'local' ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-green/10 text-brand-green border border-brand-green/20 shadow-sm">
                ● Настроен (браузер)
              </span>
            ) : configType === 'env' ? (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-brand-primary/10 text-brand-primary border border-brand-primary/20 shadow-sm">
                ● Встроенный ключ сервера
              </span>
            ) : (
              <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-rose-50 text-rose-600 border border-rose-200 shadow-sm animate-pulse">
                ● Ключ не задан
              </span>
            )}
          </div>
          <button
            onClick={() => setIsSettingsOpen(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-full bg-brand-surface hover:bg-brand-cream-dark/30 text-brand-primary transition duration-200 border border-brand-primary/20 hover:border-brand-primary/40 font-semibold text-sm cursor-pointer shadow-sm animate-fade-in"
          >
            <CogIcon className="w-4 h-4" />
            <span>Настройки API</span>
          </button>
        </div>
      </header>

      {/* Parallel Typing Session Tabs */}
      <div className="w-full max-w-7xl mx-auto mb-5 px-4 animate-fade-in">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between border border-brand-primary/10 rounded-2xl p-4 bg-brand-surface shadow-sm gap-4">
          <div className="flex flex-wrap items-center gap-2.5 overflow-x-auto w-full">
            <span className="text-xs font-bold text-brand-text-secondary uppercase tracking-wider mr-1.5 select-none font-serif flex items-center gap-1">
              <span>👥</span> Люди в типировании:
            </span>
            {sessions.map((session) => {
              const isActive = session.id === activeSessionId;
              const isEditing = editingSessionId === session.id;
              
              // Determine current TIM abbreviation for status badge
              const timAbbr = session.analysisResult?.tim?.abbreviation || session.selectedTimAbbreviation;
              const statusText = timAbbr ? `📊 ${timAbbr}` : '📝 Опрос';
              
              return (
                <div
                  key={session.id}
                  className={`flex items-center gap-2 px-3.5 py-1.5 rounded-full text-xs font-bold transition-all duration-300 border select-none ${
                    isActive
                      ? 'bg-brand-primary text-white border-brand-primary shadow-md scale-[1.01]'
                      : 'bg-brand-bg text-brand-text border-brand-primary/5 hover:border-brand-primary/20 hover:bg-brand-cream-dark/10'
                  }`}
                >
                  <div
                    onClick={() => {
                      if (!isEditing) {
                        handleSwitchSession(session.id);
                      }
                    }}
                    className="flex items-center gap-2 cursor-pointer text-left focus:outline-none"
                  >
                    <User className={`w-3.5 h-3.5 ${isActive ? 'text-white' : 'text-brand-primary'}`} />
                    {isEditing ? (
                      <input
                        type="text"
                        defaultValue={session.name}
                        autoFocus
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            handleRenameSession(session.id, e.currentTarget.value);
                            setEditingSessionId(null);
                          } else if (e.key === 'Escape') {
                            setEditingSessionId(null);
                          }
                        }}
                        onBlur={(e) => {
                          handleRenameSession(session.id, e.target.value);
                          setEditingSessionId(null);
                        }}
                        className="bg-brand-primary/45 text-brand-text border border-brand-primary outline-none w-24 font-bold px-1 py-0.5 rounded text-xs"
                        onClick={(e) => e.stopPropagation()}
                      />
                    ) : (
                      <span className="font-serif tracking-tight">{session.name}</span>
                    )}
                    <span className={`text-[9px] px-2 py-0.5 rounded-full font-mono font-medium ${
                      isActive ? 'bg-white/10 text-white/90' : 'bg-brand-primary/10 text-brand-primary'
                    }`}>
                      {statusText}
                    </span>
                  </div>

                  {/* Actions */}
                  <div className="flex items-center gap-1.5 border-l border-brand-primary/10 pl-1.5 ml-0.5">
                    {!isEditing && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingSessionId(session.id);
                        }}
                        title="Переименовать человека"
                        className={`p-0.5 rounded hover:bg-black/5 transition-colors cursor-pointer ${
                          isActive ? 'text-white/60 hover:text-white' : 'text-brand-text-secondary hover:text-brand-primary'
                        }`}
                      >
                        <Edit3 className="w-3 h-3" />
                      </button>
                    )}
                    {sessions.length > 1 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          // Custom non-blocking modal instead of browser confirm
                          setSessionToDeleteId(session.id);
                        }}
                        title="Удалить сессию"
                        className={`p-0.5 rounded hover:bg-black/5 transition-colors cursor-pointer ${
                          isActive ? 'text-white/60 hover:text-rose-200' : 'text-brand-text-secondary hover:text-rose-500'
                        }`}
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {/* Add person button */}
            <button
              type="button"
              onClick={handleAddSession}
              className="px-4 py-1.5 rounded-full text-xs font-bold border border-dashed border-brand-primary/40 text-brand-primary hover:bg-brand-primary hover:text-white hover:border-brand-primary transition-all duration-300 cursor-pointer flex items-center gap-1 shadow-sm font-serif"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>+ Новый человек</span>
            </button>
          </div>
        </div>
      </div>

      <main className="w-full max-w-7xl mx-auto flex-grow flex flex-col items-center justify-center w-full">
        {renderContent()}
      </main>

      {/* Delete Confirmation Modal Overlay */}
      {sessionToDeleteId && (
        <div className="fixed inset-0 bg-brand-dark/50 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in">
          <div className="bg-brand-surface rounded-2xl p-6 max-w-sm w-full border border-brand-primary/15 shadow-2xl space-y-4 font-sans">
            <div className="flex items-center gap-3 text-rose-500">
              <AlertTriangle className="w-7 h-7" />
              <h4 className="text-base font-bold font-serif text-brand-text">Удалить типирование?</h4>
            </div>
            <p className="text-xs text-brand-text-secondary leading-relaxed">
              Вы действительно хотите удалить сессию для человека <b>«{sessions.find(s => s.id === sessionToDeleteId)?.name}»</b>? Все введенные данные, результаты и переписка с ИИ будут полностью стерты.
            </p>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setSessionToDeleteId(null)}
                className="px-4 py-1.5 rounded-full text-xs font-bold bg-transparent hover:bg-brand-bg text-brand-text-secondary transition duration-200 cursor-pointer"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  handleDeleteSession(sessionToDeleteId);
                  setSessionToDeleteId(null);
                }}
                className="px-4 py-1.5 rounded-full text-xs font-bold bg-rose-500 hover:bg-rose-600 text-white transition duration-200 shadow-md shadow-rose-500/15 cursor-pointer"
              >
                Да, удалить
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Settings Modal */}
      {isSettingsOpen && (
        <div className="fixed inset-0 bg-brand-dark/60 backdrop-blur-sm flex items-center justify-center p-4 z-50 animate-fade-in overflow-y-auto">
          <div className="bg-brand-surface rounded-2xl p-6 max-w-2xl w-full border border-brand-primary/10 shadow-2xl relative my-8">
            <h3 className="text-xl font-bold font-serif text-brand-primary mb-3 flex items-center gap-2">
              <CogIcon className="w-6 h-6 text-brand-primary animate-spin-slow" />
              <span>Настройки провайдеров API</span>
            </h3>
            <p className="text-sm text-brand-text-secondary mb-4 leading-relaxed">
              Вы можете настроить и использовать <b>любую из 6 поддерживаемых систем ИИ</b>. Это гарантирует непрерывность работы приложения даже при высоких нагрузках или временном отключении основного сервера Gemini.
            </p>

            {/* Main active provider selector */}
            <div className="bg-brand-bg p-4 rounded-xl border border-brand-primary/5 mb-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div>
                <label className="block text-xs font-bold text-brand-primary uppercase tracking-wider mb-0.5">
                  Глобально активный провайдер ИИ
                </label>
                <p className="text-[11px] text-brand-text-secondary">
                  Все запросы на типирование и общение в чате будут направляться на этот провайдер.
                </p>
              </div>
              <select
                value={tempConfig.activeProvider}
                onChange={(e) => setTempConfig({ ...tempConfig, activeProvider: e.target.value as any })}
                className="bg-brand-surface border border-brand-cream-dark rounded-xl px-3 py-2 text-brand-text text-sm focus:outline-none focus:border-brand-primary font-semibold shadow-sm cursor-pointer"
              >
                <option value="gemini">Google Gemini (Рекомендуется)</option>
                <option value="deepseek">DeepSeek AI</option>
                <option value="qwen">Alibaba Qwen</option>
                <option value="mistral">Mistral AI</option>
                <option value="groq">Groq (Сверхбыстрый)</option>
                <option value="chatgpt">ChatGPT (OpenAI)</option>
                <option value="minimax">MiniMax (Xiaomi)</option>
              </select>
            </div>

            {/* Provider Tabs selector */}
            <div className="border-b border-brand-primary/10 mb-4 overflow-x-auto flex flex-nowrap scrollbar-thin">
              {(Object.keys(providerNames) as Array<keyof typeof providerNames>).map((prov) => {
                const isActive = tempConfig.activeProvider === prov;
                const isTabActive = activeSettingsTab === prov;
                return (
                  <button
                    key={prov}
                    onClick={() => setActiveSettingsTab(prov)}
                    className={`px-3 py-2.5 text-xs font-bold border-b-2 transition-all whitespace-nowrap cursor-pointer flex items-center gap-1.5 ${isTabActive ? 'border-brand-primary text-brand-primary bg-brand-primary/5 rounded-t-lg' : 'border-transparent text-brand-text-secondary hover:text-brand-primary'}`}
                  >
                    <span>{prov === 'gemini' ? 'Gemini' : prov === 'chatgpt' ? 'ChatGPT' : prov.toUpperCase()}</span>
                    {isActive && (
                      <span className="w-1.5 h-1.5 bg-brand-green rounded-full shadow-sm" title="Выбран как глобально активный"></span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Tab content area */}
            <div className="bg-brand-bg/50 p-4 rounded-xl border border-brand-primary/10 mb-5 animate-fade-in">
              {/* Instructions in Russian */}
              <div className="mb-4 text-xs text-brand-text-secondary border-b border-brand-primary/5 pb-3">
                <p className="font-bold text-brand-primary mb-1 uppercase tracking-wide">
                  Как получить ключ для {providerNames[activeSettingsTab]}?
                </p>
                {activeSettingsTab === 'gemini' && (
                  <p className="leading-relaxed">
                    Зарегистрируйтесь на <a href="https://aistudio.google.com/" target="_blank" rel="noopener noreferrer" className="text-brand-primary underline font-semibold hover:text-brand-secondary">Google AI Studio</a> и бесплатно создайте персональный ключ за 1 минуту. Лимиты бесплатного тарифа очень высоки и подходят для любых личных нужд.
                  </p>
                )}
                {activeSettingsTab === 'deepseek' && (
                  <p className="leading-relaxed">
                    Зарегистрируйтесь на <a href="https://platform.deepseek.com/" target="_blank" rel="noopener noreferrer" className="text-brand-primary underline font-semibold hover:text-brand-secondary">DeepSeek Platform</a>, зайдите в раздел API Keys и создайте ключ. Одна из самых умных и доступных моделей в мире.
                  </p>
                )}
                {activeSettingsTab === 'qwen' && (
                  <p className="leading-relaxed">
                    Зарегистрируйтесь в консоли <a href="https://bailian.console.aliyun.com/" target="_blank" rel="noopener noreferrer" className="text-brand-primary underline font-semibold hover:text-brand-secondary">Alibaba Cloud DashScope</a>, создайте API-ключ. Линейка моделей Qwen 2.5 является лидером среди китайских моделей с отличной поддержкой русского языка.
                  </p>
                )}
                {activeSettingsTab === 'mistral' && (
                  <p className="leading-relaxed">
                    Зарегистрируйтесь в панели разработчика <a href="https://console.mistral.ai/" target="_blank" rel="noopener noreferrer" className="text-brand-primary underline font-semibold hover:text-brand-secondary">Mistral AI Console</a>. Качественные европейские языковые модели с высокой лингвистической экспертизой.
                  </p>
                )}
                {activeSettingsTab === 'groq' && (
                  <p className="leading-relaxed">
                    Зарегистрируйтесь на <a href="https://console.groq.com/" target="_blank" rel="noopener noreferrer" className="text-brand-primary underline font-semibold hover:text-brand-secondary">Groq Cloud Console</a> и сгенерируйте API-ключ в разделе API Keys. Это абсолютно беспрецедентный сервис по скорости генерации текста.
                  </p>
                )}
                {activeSettingsTab === 'chatgpt' && (
                  <p className="leading-relaxed">
                    Зарегистрируйтесь на платформе <a href="https://platform.openai.com/" target="_blank" rel="noopener noreferrer" className="text-brand-primary underline font-semibold hover:text-brand-secondary">OpenAI Platform</a>, перейдите в API Keys и создайте ключ. Промышленный стандарт качества.
                  </p>
                )}
                {activeSettingsTab === 'minimax' && (
                  <p className="leading-relaxed">
                    Зарегистрируйтесь на платформе <a href="https://www.minimaxi.com/" target="_blank" rel="noopener noreferrer" className="text-brand-primary underline font-semibold hover:text-brand-secondary">MiniMax Platform</a>, перейдите в консоль разработчика и создайте ключ. Линейка моделей abab (abab6.5g / abab7) от Xiaomi/MiniMax обладает выдающимися лингвистическими способностями на русском языке.
                  </p>
                )}
              </div>

              {/* Input for API Key */}
              <div className="mb-4">
                <label className="block text-[10px] font-bold text-brand-text-secondary uppercase tracking-wider mb-1.5">
                  API-ключ для {providerNames[activeSettingsTab]}
                </label>
                <input
                  type="password"
                  value={tempConfig[`${activeSettingsTab}Key` as keyof typeof tempConfig]}
                  onChange={(e) => setTempConfig({ ...tempConfig, [`${activeSettingsTab}Key`]: e.target.value })}
                  placeholder={`Укажите API-ключ для ${activeSettingsTab === 'gemini' ? 'Gemini (AIzaSy...)' : activeSettingsTab === 'chatgpt' ? 'OpenAI (sk-...)' : 'ключа'}`}
                  className="w-full bg-brand-surface border border-brand-cream-dark rounded-xl px-3 py-2 text-brand-text focus:outline-none focus:border-brand-primary font-mono text-sm placeholder-brand-text-secondary/50"
                />
              </div>

              {/* Advanced Settings: Model & Custom Endpoint Base URL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-bold text-brand-text-secondary uppercase tracking-wider mb-1">
                    Модель по умолчанию
                  </label>
                  <input
                    type="text"
                    value={tempConfig[`${activeSettingsTab}Model` as keyof typeof tempConfig]}
                    onChange={(e) => setTempConfig({ ...tempConfig, [`${activeSettingsTab}Model`]: e.target.value })}
                    className="w-full bg-brand-surface border border-brand-cream-dark rounded-xl px-3 py-2 text-brand-text focus:outline-none focus:border-brand-primary text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-brand-text-secondary uppercase tracking-wider mb-1">
                    Base URL (Для прокси / зеркал)
                  </label>
                  <input
                    type="text"
                    disabled={activeSettingsTab === 'gemini'}
                    value={tempConfig[`${activeSettingsTab}BaseUrl` as keyof typeof tempConfig]}
                    onChange={(e) => setTempConfig({ ...tempConfig, [`${activeSettingsTab}BaseUrl`]: e.target.value })}
                    placeholder={activeSettingsTab === 'gemini' ? 'Используется нативный клиент Google' : 'Например, https://api.openai.com/v1'}
                    className="w-full bg-brand-surface border border-brand-cream-dark rounded-xl px-3 py-2 text-brand-text focus:outline-none focus:border-brand-primary text-xs font-mono disabled:opacity-55 disabled:cursor-not-allowed"
                  />
                </div>
              </div>

              {/* Set Active quickly */}
              {tempConfig.activeProvider !== activeSettingsTab && (
                <div className="mt-4 pt-3.5 border-t border-brand-primary/5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setTempConfig({ ...tempConfig, activeProvider: activeSettingsTab })}
                    className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-brand-primary/10 text-brand-primary hover:bg-brand-primary hover:text-white transition cursor-pointer shadow-sm"
                  >
                    ✓ Сделать {providerNames[activeSettingsTab]} активным ИИ
                  </button>
                </div>
              )}
            </div>

            {/* Free Keys Guide Toggle & Panel */}
            <div className="mt-4 mb-4 border border-brand-primary/25 rounded-xl overflow-hidden bg-brand-primary/5">
              <button
                type="button"
                onClick={() => setShowFreeKeysGuide(!showFreeKeysGuide)}
                className="w-full text-left px-4 py-3 bg-brand-primary/10 hover:bg-brand-primary/15 transition-all flex items-center justify-between font-serif font-bold text-sm text-brand-primary cursor-pointer"
              >
                <span className="flex items-center gap-2">
                  <span className="text-base">⚡</span>
                  Гид по БЕСПЛАТНЫМ ключам и прокси (Хабр)
                </span>
                <span>{showFreeKeysGuide ? '▲ Свернуть' : '▼ Развернуть'}</span>
              </button>

              {showFreeKeysGuide && (
                <div className="p-4 border-t border-brand-primary/15 space-y-4 text-xs leading-relaxed max-h-[350px] overflow-y-auto">
                  
                  {/* Habr Link Box */}
                  <div className="bg-white border-l-4 border-brand-primary p-3 rounded-r-lg shadow-sm">
                    <p className="font-semibold text-brand-text mb-1 text-[11px]">
                      📖 Полезнейший материал на Хабре:
                    </p>
                    <a 
                      href="https://habr.com/ru/articles/1041398/" 
                      target="_blank" 
                      rel="noopener noreferrer" 
                      className="text-brand-primary underline hover:text-brand-secondary font-bold flex items-center gap-1.5"
                    >
                      Как получить бесплатные API-ключи для ИИ-моделей ↗
                    </a>
                    <p className="text-[10px] text-brand-text-secondary mt-1">
                      Статья подробно объясняет, как запустить любые современные языковые модели (Gemini, ChatGPT, DeepSeek, Claude) абсолютно бесплатно, без использования зарубежных банковских карт и сложных регистраций.
                    </p>
                  </div>

                  {/* 1. Google AI Studio Mockup (Visual Screenshot) */}
                  <div className="space-y-2 border-b border-brand-primary/10 pb-3">
                    <h4 className="font-bold text-brand-primary uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                      <span>1.</span> Google AI Studio (Gemini Key)
                    </h4>
                    <p className="text-brand-text-secondary">
                      Google предоставляет <b>полностью бесплатные ключи</b> для разработчиков с щедрыми лимитами (до 15 запросов в минуту!).
                    </p>
                    
                    {/* Visual Mockup Schema for AI Studio */}
                    <div className="bg-slate-900 text-slate-100 rounded-lg p-3 font-sans text-[10px] shadow-inner border border-slate-700 select-none">
                      <div className="flex justify-between items-center border-b border-slate-700 pb-1.5 mb-2 text-slate-400">
                        <span className="font-mono text-[9px] flex items-center gap-1">
                          <span className="w-2 h-2 rounded-full bg-red-500"></span>
                          <span className="w-2 h-2 rounded-full bg-yellow-500"></span>
                          <span className="w-2 h-2 rounded-full bg-green-500"></span>
                          <span>https://aistudio.google.com/app/apikey</span>
                        </span>
                        <span className="bg-slate-800 px-1.5 py-0.5 rounded text-[8px] border border-slate-700 text-slate-300">Google AI Studio</span>
                      </div>
                      
                      <div className="flex gap-2">
                        {/* Sidebar Mockup */}
                        <div className="w-1/4 border-r border-slate-800 pr-1.5 space-y-1 text-[9px] text-slate-400">
                          <div className="font-bold text-slate-300">Меню</div>
                          <div className="bg-blue-600/20 text-blue-400 font-semibold px-1 py-0.5 rounded border border-blue-500/25">🔑 Get API Key</div>
                          <div className="px-1 py-0.5 opacity-60">📁 Prompts</div>
                          <div className="px-1 py-0.5 opacity-60">⚙️ Settings</div>
                        </div>
                        
                        {/* Content Mockup */}
                        <div className="w-3/4 space-y-2 pl-1">
                          <div className="text-xs font-bold text-white">Create a new API Key</div>
                          <p className="text-[9px] text-slate-400 leading-tight">Создайте персональный ключ для доступа к Gemini 1.5 Pro и 1.5 Flash.</p>
                          
                          <div className="flex gap-2 items-center pt-1">
                            {/* Blue Button Mockup */}
                            <button type="button" className="bg-blue-600 hover:bg-blue-500 text-white font-bold py-1 px-2.5 rounded shadow-md border border-blue-400/20 text-[9px]">
                              ➕ Create API Key
                            </button>
                            <span className="text-slate-500 font-mono text-[8px]">← Нажмите сюда</span>
                          </div>
                          
                          <div className="bg-slate-950 p-1.5 rounded border border-slate-800 font-mono text-slate-400 flex justify-between items-center mt-1.5 text-[9px]">
                            <span>API_Key: AIzaSyD...xxxx_xxx</span>
                            <span className="text-blue-400 font-bold uppercase text-[8px]">Copy ✓</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 2. Groq Cloud Mockup (Visual Screenshot) */}
                  <div className="space-y-2 border-b border-brand-primary/10 pb-3">
                    <h4 className="font-bold text-brand-primary uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                      <span>2.</span> Groq Cloud Console (Llama-3 & Gemma-2)
                    </h4>
                    <p className="text-brand-text-secondary">
                      Сервис Groq предлагает сверхбыстрые чипы LPU и <b>абсолютно бесплатные лимиты</b> на мощнейшие открытые модели. Ключ получается за 30 секунд.
                    </p>

                    {/* Visual Mockup Schema for Groq */}
                    <div className="bg-zinc-950 text-zinc-100 rounded-lg p-3 font-sans text-[10px] shadow-inner border border-zinc-800 select-none">
                      <div className="flex justify-between items-center border-b border-zinc-800 pb-1.5 mb-2 text-zinc-500">
                        <span className="font-mono text-[9px] flex items-center gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-zinc-700"></span>
                          <span>https://console.groq.com/keys</span>
                        </span>
                        <span className="bg-zinc-900 px-1.5 py-0.5 rounded text-[8px] text-orange-400 border border-zinc-800 font-bold">GROQ CLOUD</span>
                      </div>

                      <div className="flex gap-2">
                        {/* Sidebar */}
                        <div className="w-1/4 border-r border-zinc-900 pr-1.5 space-y-1 text-[9px] text-zinc-400">
                          <div className="px-1 py-0.5 opacity-60">Playground</div>
                          <div className="bg-orange-500/10 text-orange-400 font-semibold px-1 py-0.5 rounded border border-orange-500/20">🔑 API Keys</div>
                          <div className="px-1 py-0.5 opacity-60">Limits</div>
                        </div>

                        {/* Content */}
                        <div className="w-3/4 space-y-2 pl-1">
                          <div className="text-xs font-bold text-white">Generate API Key</div>
                          
                          <div className="bg-zinc-900 p-2 rounded border border-zinc-800 space-y-1.5">
                            <label className="text-[8px] text-zinc-400 uppercase font-bold">Name (Optional)</label>
                            <input type="text" disabled placeholder="My App Key" className="w-full bg-zinc-950 border border-zinc-800 rounded px-1.5 py-0.5 text-[8px] text-zinc-300" />
                            
                            <button type="button" className="w-full bg-orange-500 text-black font-bold py-1 px-2 rounded hover:bg-orange-400 text-[9px] uppercase tracking-wider">
                              ⚡ Create API Key
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* 3. OpenAI & Mirrors */}
                  <div className="space-y-2">
                    <h4 className="font-bold text-brand-primary uppercase tracking-wider text-[11px] flex items-center gap-1.5">
                      <span>3.</span> Бесплатные прокси-зеркала для РФ и СНГ
                    </h4>
                    <p className="text-brand-text-secondary">
                      Если у вас нет зарубежной карты или доступа к оригинальным сайтам, вы можете использовать <b>бесплатные прокси-зеркала и шлюзы</b> (например, VseGPT, OpenRouter или общедоступные прокси).
                    </p>
                    <p className="text-brand-text-secondary font-semibold">
                      Как настроить зеркало в этом приложении:
                    </p>
                    <div className="bg-brand-surface border border-brand-primary/20 rounded-lg p-3 space-y-2 text-[10px]">
                      <div className="flex items-center gap-2">
                        <span className="w-4 h-4 rounded-full bg-brand-primary/10 text-brand-primary flex items-center justify-center font-bold text-[9px]">A</span>
                        <span>Укажите API-ключ, полученный на прокси-платформе.</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-4 h-4 rounded-full bg-brand-primary/10 text-brand-primary flex items-center justify-center font-bold text-[9px]">B</span>
                        <span>В поле <b>Base URL (Для прокси / зеркал)</b> вставьте адрес шлюза (например, <code className="bg-brand-bg px-1 py-0.5 rounded text-rose-600 font-mono text-[9px]">https://api.vsegpt.ru/v1</code> или <code className="bg-brand-bg px-1 py-0.5 rounded text-rose-600 font-mono text-[9px]">https://openrouter.ai/api/v1</code>).</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="w-4 h-4 rounded-full bg-brand-primary/10 text-brand-primary flex items-center justify-center font-bold text-[9px]">C</span>
                        <span>Укажите точное название нужной модели в поле <b>Модель по умолчанию</b>.</span>
                      </div>
                    </div>
                  </div>

                </div>
              )}
            </div>

            {/* Modal Controls */}
            <div className="flex justify-between items-center pt-3 border-t border-brand-primary/10">
              <button
                type="button"
                onClick={() => {
                  // Reset key for currently viewed tab
                  setTempConfig({
                    ...tempConfig,
                    [`${activeSettingsTab}Key`]: ''
                  });
                }}
                className="px-3.5 py-1.5 rounded-full text-xs font-bold bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200 transition duration-200 cursor-pointer"
              >
                Очистить текущий ключ
              </button>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setTempConfig(settingsConfig);
                    setIsSettingsOpen(false);
                  }}
                  className="px-4 py-2 rounded-full text-xs font-bold bg-transparent hover:bg-brand-bg text-brand-text-secondary transition duration-200 cursor-pointer"
                >
                  Отмена
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveSettings(tempConfig)}
                  className="px-5 py-2 rounded-full text-xs font-bold bg-brand-primary hover:bg-brand-secondary text-white transition duration-200 shadow-md shadow-brand-primary/25 cursor-pointer"
                >
                  Сохранить настройки
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Footer in indikov.ru style */}
      <footer className="w-full max-w-7xl mx-auto mt-12 pt-6 border-t border-brand-primary/10 text-center text-xs text-brand-text-secondary pb-4 font-sans flex flex-col sm:flex-row justify-between items-center gap-4">
        <span>© 2026 Соционический Типировщик — НейроИндыков. Все права защищены.</span>
        <div className="flex gap-4">
          <a href="https://t.me/andreyjurievich" target="_blank" rel="noopener noreferrer" className="hover:text-brand-primary transition">Telegram</a>
          <a href="https://vk.com/andrupsy" target="_blank" rel="noopener noreferrer" className="hover:text-brand-primary transition">ВКонтакте</a>
          <a href="https://indikov.ru" target="_blank" rel="noopener noreferrer" className="hover:text-brand-primary transition font-semibold">indikov.ru</a>
        </div>
      </footer>
    </div>
  );
};

export default App;
