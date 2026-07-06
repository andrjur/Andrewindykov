import React, { useState, useEffect, useRef, useCallback } from 'react';
import { useSpeechRecognition } from '../hooks/useSpeechRecognition';
import { MicrophoneIcon, StopIcon, PaperAirplaneIcon } from './Icons';
import { transcribeAudio } from '../services/geminiService';

interface MonologueScreenProps {
  onComplete: (monologue: string) => void;
  initialMonologue: string;
  error?: string | null;
}

const fileToBase64 = (file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsDataURL(file);
        reader.onload = () => {
            const base64String = (reader.result as string).split(',')[1];
            resolve(base64String);
        };
        reader.onerror = error => reject(error);
    });
}

interface TopicSection {
  title: string;
  subtitle: string;
  questions: string[];
}

const TOPIC_SECTIONS: TopicSection[] = [
  {
    title: "Раздел 1: Ваш путь и эволюция целей",
    subtitle: "Запишите эссе на тему того, как менялись ваши взгляды с возрастом, ИЛИ ответьте на вопросы:",
    questions: [
      "Что было вашей главной целью и мерилом успеха в 20–25 лет?",
      "Как изменились ваши приоритеты к 30–35 годам (или сейчас)?",
      "Что является вашей главной движущей силой сегодня? Зачем вы просыпаетесь по утрам?",
      "Вспомните свою самую болезненную неудачу. Как вы с ней справились?",
      "Какой самый важный жизненный урок вы усвоили на данный момент?"
    ]
  },
  {
    title: "Раздел 2: Идеальная среда и лидерство",
    subtitle: "Опишите идеальную для вас команду и рабочую среду ИЛИ ответьте на вопросы:",
    questions: [
      "Опишите коллектив, в котором вы бы максимально раскрыли свой потенциал. Какая там атмосфера?",
      "Как должен вести себя идеальный начальник/лидер?",
      "Какую роль в компании людей обычно играете вы сами?",
      "Если нужно выбрать что-то одно, что для вас важнее: абсолютная безопасность, сила и победа над конкурентами, строгий порядок, максимальная эффективность, теплая атмосфера или свобода творчества? Почему?",
      "Что вас больше всего бесит в поведении других людей?"
    ]
  },
  {
    title: "Раздел 3: Порядок, правила и справедливость",
    subtitle: "Порассуждайте о том, для чего нужны законы, ИЛИ ответьте на вопросы:",
    questions: [
      "Для чего, по-вашему, существуют правила в обществе?",
      "Являются ли правила абсолютом, или это инструмент, который можно нарушать? Если можно, то когда?",
      "Что такое \"справедливость\" лично в вашем понимании?",
      "Как вы реагируете, когда вам говорят: \"Таковы правила, делай так и никак иначе\"?",
      "Вам комфортнее работать по четкой, пошаговой инструкции или когда вам дают полную свободу действий, но требуют результат?"
    ]
  },
  {
    title: "Раздел 4: Конфликт и сотрудничество",
    subtitle: "Опишите вашу стратегию в конфликтах ИЛИ ответьте на вопросы:",
    questions: [
      "Как вы обычно ведете себя при серьезном конфликте интересов?",
      "Какова ваша главная цель в споре: доказать истину, сохранить отношения, найти компромисс или победить любой ценой?",
      "Как вы справляетесь с негативными эмоциями (гнев, обида)? Легко ли вам их выражать?",
      "Насколько для вас важно, чтобы ваше мнение было принято окружающими?",
      "Вы легко прощаете людей или долго помните обиды?"
    ]
  },
  {
    title: "Раздел 5: Общая картина и смысл",
    subtitle: "Порассуждайте о смысле жизни и будущем ИЛИ ответьте на вопросы:",
    questions: [
      "Что для вас значит слово \"успех\"? Как вы понимаете, что человек успешен?",
      "Какова, по-вашему, главная цель человеческого существования?",
      "Каким вы видите будущее человечества лет через 50?",
      "Что вас больше всего вдохновляет в этом мире?",
      "Если бы у вас были безграничные ресурсы, какую одну глобальную проблему вы бы решили?"
    ]
  }
];

const MonologueScreen: React.FC<MonologueScreenProps> = ({ onComplete, initialMonologue, error: initialError }) => {
  const [monologue, setMonologue] = useState(initialMonologue);
  const { status, startListening, stopListening, hasRecognitionSupport } = useSpeechRecognition(monologue, setMonologue);
  const isListening = status === 'listening' || status === 'reconnecting';
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  
  const [isDragging, setIsDragging] = useState(false);
  const [isTranscribing, setIsTranscribing] = useState(false);
  const [currentError, setCurrentError] = useState(initialError);

  useEffect(() => {
    if (textareaRef.current) {
        textareaRef.current.scrollTop = textareaRef.current.scrollHeight;
    }
  }, [monologue]);

  const handleComplete = () => {
      if (monologue.trim().length > 50) {
          onComplete(monologue);
      }
  }
  
  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(true);
  };
  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
  };
  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
  };
  
  const handleDrop = useCallback(async (e: React.DragEvent<HTMLDivElement>) => {
      e.preventDefault();
      e.stopPropagation();
      setIsDragging(false);
      setCurrentError(null);

      const files = [...e.dataTransfer.files];
      if (!files || files.length === 0) return;

      const file = files[0];
      const supportedTypes = ['audio/ogg', 'audio/mpeg', 'audio/mp3'];
      if (!supportedTypes.includes(file.type)) {
          setCurrentError("Неверный тип файла. Пожалуйста, загрузите .ogg или .mp3 файл.");
          return;
      }
      
      setIsTranscribing(true);
      try {
        const base64Data = await fileToBase64(file);
        const mimeType = file.type === 'audio/mp3' ? 'audio/mpeg' : file.type;
        const transcribedText = await transcribeAudio(base64Data, mimeType);
        setMonologue(prev => prev ? `${prev}\n\n${transcribedText}` : transcribedText);
      } catch (e: any) {
          setCurrentError(e.message || "Произошла ошибка при обработке файла.");
      } finally {
        setIsTranscribing(false);
      }
  }, []);

  return (
    <div className="p-4 sm:p-6 md:p-8 bg-brand-surface rounded-xl shadow-2xl animate-fade-in w-full relative"
         onDrop={handleDrop}
         onDragOver={handleDragOver}
         onDragEnter={handleDragEnter}
         onDragLeave={handleDragLeave}
    >
      <div className="text-center mb-6">
        <h1 className="text-4xl md:text-5xl font-bold font-serif text-brand-accent mb-2">
            Соционический Типировщик
        </h1>
        <p className="text-base md:text-lg text-brand-text-secondary max-w-3xl mx-auto leading-relaxed">
            Поразмышляйте над темами справочника слева и запишите рассказ. Говорите, пишите ответы или <strong className="text-brand-primary">перетащите аудиофайл (.mp3, .ogg)</strong>. Чем подробнее вы ответите, тем точнее нейросеть определит ваш социотип!
        </p>
      </div>

       {currentError && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-3 rounded-lg relative mb-6 text-center shadow-sm" role="alert">
          <strong className="font-bold">Ошибка: </strong>
          <span className="block sm:inline">{currentError}</span>
        </div>
      )}

      {/* Main Grid Area */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 w-full items-stretch relative min-h-[500px] lg:h-[62vh] lg:max-h-[680px]">
        {/* Drag & Drop Overlay */}
        {isDragging && (
            <div className="absolute inset-0 bg-brand-primary/50 border-4 border-dashed border-brand-accent rounded-xl flex items-center justify-center z-20 backdrop-blur-[2px] transition-all">
                <p className="text-2xl font-bold text-white bg-brand-dark/80 px-8 py-4 rounded-2xl shadow-2xl border border-brand-accent/30 animate-pulse">
                  Перетащите аудиофайл сюда
                </p>
            </div>
        )}

        {/* Left Column: Handbook of reference questions (Desktop & Mobile Scrollable) */}
        <div className="lg:col-span-6 flex flex-col bg-brand-bg border border-brand-cream-dark rounded-xl p-5 overflow-hidden h-full shadow-inner">
          <div className="flex items-center justify-between mb-3 pb-2.5 border-b border-brand-primary/10">
            <h3 className="font-serif font-bold text-brand-primary text-base md:text-lg flex items-center gap-2">
              <svg className="w-5 h-5 text-brand-primary" fill="none" stroke="currentColor" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"></path>
              </svg>
              <span>👇 ТЕМЫ ДЛЯ АУДИО</span>
            </h3>
            <span className="text-[10px] font-bold font-mono text-brand-text-secondary bg-brand-cream-dark/50 px-2.5 py-0.5 rounded-full uppercase tracking-wider">
              5 разделов
            </span>
          </div>
          
          <p className="text-xs text-brand-text-secondary mb-4 leading-relaxed italic">
            Выбирайте любые блоки или ответьте на все вопросы для максимальной точности типирования:
          </p>
          
          {/* Scrollable List of Sections */}
          <div className="flex-grow overflow-y-auto space-y-4 pr-1.5 scrollbar-thin scrollbar-thumb-brand-cream-dark scrollbar-track-transparent text-left">
            {TOPIC_SECTIONS.map((section, idx) => (
              <div key={idx} className="bg-brand-surface border border-brand-cream-dark rounded-xl p-4 shadow-sm relative overflow-hidden transition-all hover:shadow">
                <div className="absolute top-0 left-0 w-1 h-full bg-brand-primary/40"></div>
                <h4 className="font-serif font-bold text-brand-primary text-sm md:text-base mb-1 pl-1">
                  {section.title}
                </h4>
                <p className="text-xs text-brand-text-secondary font-medium mb-2.5 pl-1 leading-relaxed">
                  {section.subtitle}
                </p>
                <ul className="space-y-1.5 pl-1">
                  {section.questions.map((q, qidx) => (
                    <li key={qidx} className="text-xs text-brand-text leading-relaxed flex items-start gap-1.5">
                      <span className="text-brand-gold font-bold mt-0.5">•</span>
                      <span>{q}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Right Column: Textarea Workspace */}
        <div className="lg:col-span-6 flex flex-col h-full w-full relative">
          <div className="relative flex-grow h-[350px] lg:h-full">
               <textarea
                  ref={textareaRef}
                  value={monologue}
                  onChange={(e) => setMonologue(e.target.value)}
                  placeholder="Запишите ваши мысли, используя темы слева как подсказки. Начните говорить с микрофона, пишите текст вручную или просто перетащите сюда аудиофайл (.mp3, .ogg)..."
                  className="w-full h-full p-5 pr-16 bg-brand-bg/40 border-2 border-brand-cream-dark rounded-xl resize-none focus:outline-none focus:ring-2 focus:ring-brand-primary/50 focus:border-brand-primary text-brand-text placeholder-brand-text-secondary/55 text-base md:text-lg leading-relaxed shadow-inner"
              />
              {isTranscribing && (
                  <div className="absolute inset-0 bg-brand-bg/85 flex flex-col items-center justify-center rounded-xl backdrop-blur-sm z-10">
                      <div className="w-12 h-12 border-4 border-dashed rounded-full animate-spin border-brand-accent"></div>
                      <p className="mt-4 text-brand-text font-semibold animate-pulse">Распознавание и транскрибация речи...</p>
                  </div>
              )}
              {hasRecognitionSupport && (
                  <button
                      onClick={isListening ? stopListening : startListening}
                      className={`absolute top-4 right-4 p-4 rounded-full transition-all duration-300 shadow-lg cursor-pointer ${isListening ? 'bg-red-500 text-white animate-pulse scale-110 hover:bg-red-600' : 'bg-brand-primary text-white hover:bg-brand-secondary hover:scale-105'} ${status === 'reconnecting' ? 'bg-yellow-500' : ''}`}
                      aria-label={isListening ? "Остановить запись" : "Начать запись"}
                  >
                      {isListening ? <StopIcon/> : <MicrophoneIcon />}
                  </button>
              )}
          </div>
           <div className="flex flex-col sm:flex-row justify-between items-center mt-4 gap-3.5">
              <span className="text-xs font-semibold text-brand-text-secondary">
                {monologue.trim().length < 50 ? (
                  <span className="text-amber-600">
                    Минимум 50 символов (введено: {monologue.trim().length}/50)
                  </span>
                ) : (
                  <span className="text-brand-green">
                    ✓ Готово для анализа ({monologue.trim().length} символов)
                  </span>
                )}
              </span>
              <button
                  onClick={handleComplete}
                  disabled={monologue.trim().length < 50 || isTranscribing}
                  className="w-full sm:w-auto flex items-center justify-center gap-2 px-10 py-4 bg-brand-primary text-white font-bold text-lg rounded-xl hover:bg-brand-secondary active:scale-98 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-md shadow-brand-primary/20 cursor-pointer"
              >
                  Анализировать ответы
                  <PaperAirplaneIcon />
              </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MonologueScreen;
