import { GoogleGenAI, Type } from "@google/genai";
import { AnalysisResult, ChatMessage, ChatResponse } from '../types';
import { TIM_DEFINITIONS, REININ_DICHOTOMIES } from '../constants';

export interface ProviderConfig {
  provider: 'gemini' | 'deepseek' | 'qwen' | 'mistral' | 'groq' | 'chatgpt' | 'minimax';
  apiKey: string;
  model: string;
  baseUrl: string;
}

export const getActiveProviderConfig = (): ProviderConfig => {
  if (typeof window === 'undefined') {
    return {
      provider: 'gemini',
      apiKey: process.env.API_KEY || process.env.GEMINI_API_KEY || '',
      model: 'gemini-3.5-flash',
      baseUrl: ''
    };
  }

  const provider = (localStorage.getItem('ACTIVE_PROVIDER') || 'gemini') as ProviderConfig['provider'];
  
  let apiKey = '';
  let model = '';
  let baseUrl = '';

  switch (provider) {
    case 'gemini':
      apiKey = localStorage.getItem('GEMINI_API_KEY') || '';
      if (!apiKey) {
        apiKey = process.env.API_KEY || process.env.GEMINI_API_KEY || '';
      }
      model = localStorage.getItem('GEMINI_MODEL') || 'gemini-3.5-flash';
      baseUrl = '';
      break;
    case 'deepseek':
      apiKey = localStorage.getItem('DEEPSEEK_API_KEY') || '';
      model = localStorage.getItem('DEEPSEEK_MODEL') || 'deepseek-chat';
      baseUrl = localStorage.getItem('DEEPSEEK_BASE_URL') || 'https://api.deepseek.com/v1';
      break;
    case 'qwen':
      apiKey = localStorage.getItem('QWEN_API_KEY') || '';
      model = localStorage.getItem('QWEN_MODEL') || 'qwen-plus';
      baseUrl = localStorage.getItem('QWEN_BASE_URL') || 'https://dashscope.aliyuncs.com/compatible-mode/v1';
      break;
    case 'mistral':
      apiKey = localStorage.getItem('MISTRAL_API_KEY') || '';
      model = localStorage.getItem('MISTRAL_MODEL') || 'mistral-large-latest';
      baseUrl = localStorage.getItem('MISTRAL_BASE_URL') || 'https://api.mistral.ai/v1';
      break;
    case 'groq':
      apiKey = localStorage.getItem('GROQ_API_KEY') || '';
      model = localStorage.getItem('GROQ_MODEL') || 'llama-3.3-70b-versatile';
      baseUrl = localStorage.getItem('GROQ_BASE_URL') || 'https://api.groq.com/openai/v1';
      break;
    case 'chatgpt':
      apiKey = localStorage.getItem('CHATGPT_API_KEY') || '';
      model = localStorage.getItem('CHATGPT_MODEL') || 'gpt-4o-mini';
      baseUrl = localStorage.getItem('CHATGPT_BASE_URL') || 'https://api.openai.com/v1';
      break;
    case 'minimax':
      apiKey = localStorage.getItem('MINIMAX_API_KEY') || '';
      model = localStorage.getItem('MINIMAX_MODEL') || 'abab6.5g-chat';
      baseUrl = localStorage.getItem('MINIMAX_BASE_URL') || 'https://api.minimax.chat/v1';
      break;
  }

  return { provider, apiKey, model, baseUrl };
};

const getAiInstance = (): GoogleGenAI => {
  const config = getActiveProviderConfig();
  const apiKey = config.apiKey;

  if (!apiKey || apiKey === 'undefined' || apiKey === 'null' || apiKey.trim() === '') {
    throw new Error(
      "API_KEY_MISSING: API-ключ не задан. Пожалуйста, откройте настройки API в правом верхнем углу и укажите ваш ключ."
    );
  }

  return new GoogleGenAI({ apiKey });
};

export const isOverloadedError = (error: any): boolean => {
  if (!error) return false;
  const msg = String(error.message || error.stack || error.statusText || JSON.stringify(error)).toLowerCase();
  const status = error.status || error.statusCode || 0;
  return (
    status === 503 ||
    status === 429 ||
    msg.includes("503") ||
    msg.includes("429") ||
    msg.includes("high demand") ||
    msg.includes("overloaded") ||
    msg.includes("try again later") ||
    msg.includes("unavailable") ||
    msg.includes("resourceexhausted") ||
    msg.includes("resource_exhausted") ||
    msg.includes("quota") ||
    msg.includes("limit") ||
    msg.includes("rate limit") ||
    msg.includes("rate_limit") ||
    msg.includes("temporarily")
  );
};

export const cleanJsonResponse = (text: string): string => {
  let cleaned = text.trim();
  if (cleaned.startsWith("```json")) {
    cleaned = cleaned.substring(7);
  } else if (cleaned.startsWith("```")) {
    cleaned = cleaned.substring(3);
  }
  if (cleaned.endsWith("```")) {
    cleaned = cleaned.substring(0, cleaned.length - 3);
  }
  return cleaned.trim();
};

const callOpenAICompatibleAPI = async (
  config: ProviderConfig,
  systemInstruction: string,
  userMessage: string,
  isJson: boolean = false
): Promise<string> => {
  if (!config.apiKey || config.apiKey.trim() === '') {
    throw new Error(
      `API_KEY_MISSING: API-ключ для провайдера ${config.provider.toUpperCase()} не задан. Пожалуйста, откройте настройки API и укажите ваш ключ.`
    );
  }

  const url = `${config.baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${config.apiKey.trim()}`
  };

  const body: any = {
    model: config.model,
    messages: [
      { role: 'system', content: systemInstruction },
      { role: 'user', content: userMessage }
    ],
    temperature: 0.2
  };

  if (isJson) {
    body.response_format = { type: 'json_object' };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text();
    let parsedError: any = null;
    try {
      parsedError = JSON.parse(errorText);
    } catch {}
    
    const status = response.status;
    const errorMsg = parsedError?.error?.message || errorText || `HTTP error ${status}`;
    const customError: any = new Error(errorMsg);
    customError.status = status;
    throw customError;
  }

  const result = await response.json();
  const text = result?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("Не удалось получить текстовый ответ от провайдера.");
  }

  return text;
};

const callOpenAICompatibleChat = async (
  config: ProviderConfig,
  systemInstruction: string,
  history: ChatMessage[],
  isJson: boolean = false
): Promise<string> => {
  if (!config.apiKey || config.apiKey.trim() === '') {
    throw new Error(
      `API_KEY_MISSING: API-ключ для провайдера ${config.provider.toUpperCase()} не задан. Пожалуйста, откройте настройки API и укажите ваш ключ.`
    );
  }

  const url = `${config.baseUrl}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${config.apiKey.trim()}`
  };

  const messages = [
    { role: 'system', content: systemInstruction },
    ...history.map(msg => ({
      role: msg.role === 'user' ? 'user' : 'assistant',
      content: msg.content
    }))
  ];

  const body: any = {
    model: config.model,
    messages,
    temperature: 0.7
  };

  if (isJson) {
    body.response_format = { type: 'json_object' };
  }

  const response = await fetch(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    const errorText = await response.text();
    let parsedError: any = null;
    try {
      parsedError = JSON.parse(errorText);
    } catch {}
    
    const status = response.status;
    const errorMsg = parsedError?.error?.message || errorText || `HTTP error ${status}`;
    const customError: any = new Error(errorMsg);
    customError.status = status;
    throw customError;
  }

  const result = await response.json();
  const text = result?.choices?.[0]?.message?.content;
  if (!text) {
    throw new Error("Не удалось получить текстовый ответ от провайдера.");
  }

  return text;
};

const analysisSchema = {
  type: Type.OBJECT,
  properties: {
    tim: {
      type: Type.OBJECT,
      properties: {
        abbreviation: {
          type: Type.STRING,
          description: "Трехбуквенная аббревиатура социотипа (например, ИЛЭ, СЭИ)."
        },
        name: {
          type: Type.STRING,
          description: "Полное название социотипа (например, Дон Кихот, Дюма)."
        }
      },
      required: ["abbreviation", "name"]
    },
    summary: {
      type: Type.STRING,
      description: "Краткое (2-3 предложения) общее описание личности и сильных сторон на основе монолога."
    },
    dichotomies: {
      type: Type.ARRAY,
      description: "Массив из 16 объектов, по одному для каждой дихотомии Рейнина (включая 'Квадра').",
      items: {
        type: Type.OBJECT,
        properties: {
          name: {
            type: Type.STRING,
            description: "Название дихотомии Рейнина (например, 'Экстраверсия / Интроверсия'). Для квадры использовать 'Квадра'."
          },
          result: {
            type: Type.STRING,
            description: "Определенный полюс дихотомии (например, 'Экстраверсия'). Для квадры: 'Альфа', 'Бэта', 'Гамма' или 'Дельта'."
          },
          confidence: {
            type: Type.NUMBER,
            description: "Уверенность в результате по 100-балльной шкале (например, 85)."
          },
          justification_pole1: {
            type: Type.STRING,
            description: "Обоснование для первого полюса дихотомии (например, для 'Экстраверсии'). Должно включать цитату."
          },
          justification_pole2: {
            type: Type.STRING,
            description: "Обоснование для второго полюса дихотомии (например, для 'Интроверсии'). Должно включать цитату."
          }
        },
        required: ["name", "result", "confidence", "justification_pole1", "justification_pole2"]
      }
    }
  },
  required: ["tim", "summary", "dichotomies"]
};

export const analyzeMonologue = async (
  monologue: string, 
  lockedDichotomies: Record<string, string>,
  chatHistory?: ChatMessage[],
  lockedPsychosophy?: Record<string, any>
): Promise<AnalysisResult> => {
  let lockedInstruction = '';
  const lockedEntries = Object.entries(lockedDichotomies);

  if (lockedEntries.length > 0) {
    const instructions = lockedEntries.map(([name, result]) => {
        if (name === 'Квадра') {
            const quadraTims = Object.entries(TIM_DEFINITIONS)
                .filter(([_, def]) => def['Квадра'] === result)
                .map(([abbr, def]) => `${def.name} (${abbr})`)
                .join(', ');
            return `**ОГРАНИЧЕНИЕ ПО КВАДРЕ:** Пользователь уверен, что его квадра - **"${result}"**. Рассматривай только следующие ТИМы: **${quadraTims}**.`;
        } else {
            return `**ОГРАНИЧЕНИЕ ПО ПРИЗНАКУ:** Пользователь уверен, что по дихотомии **"${name}"** у него полюс **"${result}"**.`;
        }
    }).join('\n');

    lockedInstruction = `**ВАЖНЕЙШИЕ ОГРАНИЧЕНИЯ: ПОЛЬЗОВАТЕЛЬ ЗАБЛОКИРОВАЛ ${lockedEntries.length} ПРИЗНАК(А).**
ТЫ ОБЯЗАН ПРИНЯТЬ ЭТИ ОГРАНИЧЕНИЯ КАК НЕОСПОРИМУЮ ИСТИНУ. Весь твой дальнейший анализ должен строиться с учетом этих ограничений.
${instructions}
При определении итогового ТИМа рассматривай только те ТИМы, которые соответствуют **ВСЕМ** заблокированным признакам.`;
  }

  if (lockedPsychosophy && Object.keys(lockedPsychosophy).length > 0) {
    const psInstructions = Object.entries(lockedPsychosophy).map(([funcName, lockVal]) => {
      if (lockVal === 1 || lockVal === 2 || lockVal === 3 || lockVal === 4 || typeof lockVal === 'number' || !isNaN(Number(lockVal))) {
        return `**ОГРАНИЧЕНИЕ ПО ПСИХОСОФИИ:** Функция Психософии **"${funcName}"** находится строго на **${lockVal}-й** позиции.`;
      } else if (lockVal === 'strong') {
        return `**ОГРАНИЧЕНИЕ ПО ПСИХОСОФИИ:** Функция Психософии **"${funcName}"** является СИЛЬНОЙ (строго на **1-й** или **2-й** позиции в типе).`;
      } else if (lockVal === 'weak') {
        return `**ОГРАНИЧЕНИЕ ПО ПСИХОСОФИИ:** Функция Психософии **"${funcName}"** является СЛАБОЙ (строго на **3-й** или **4-й** позиции в типе).`;
      } else if (lockVal === 'process') {
        return `**ОГРАНИЧЕНИЕ ПО ПСИХОСОФИИ:** Функция Психософии **"${funcName}"** является ПРОЦЕССИОННОЙ (строго на **2-й** или **3-й** позиции в типе).`;
      } else if (lockVal === 'result') {
        return `**ОГРАНИЧЕНИЕ ПО ПСИХОСОФИИ:** Функция Психософии **"${funcName}"** является РЕЗУЛЬТАТИВНОЙ (строго на **1-й** или **4-й** позиции в типе).`;
      }
      return '';
    }).filter(Boolean).join('\n');

    lockedInstruction += `\n\n**ОГРАНИЧЕНИЯ ПО ПСИХОСОФИИ (АФАНАСЬЕВ):**
ТЫ ОБЯЗАН определить такой ТИМ, у которого канонический тип Психософии полностью удовлетворяет следующим заблокированным ограничениям:
${psInstructions}
Убедись, что итоговый ТИМ согласуется с этими предпочтениями по функциям Психософии. Если ограничений несколько, ТИМ должен отвечать ВСЕМ из них.`;
  }

  let chatContextInstruction = '';
  if (chatHistory && chatHistory.length > 0) {
    const formattedDialogue = chatHistory
      .filter(msg => msg.content)
      .map(msg => `${msg.role === 'user' ? 'Пользователь (Вопрос)' : 'Ассистент (Ответ)'}: ${msg.content}`)
      .join('\n\n');

    chatContextInstruction = `\n\n### **КРИТИЧЕСКИ ВАЖНО: КОНТЕКСТ ДИАЛОГА С ПОЛЬЗОВАТЕЛЕМ (ОБУЧЕНИЕ ИИ)**
Пользователь вел с тобой диалог после первого анализа. В этом диалоге содержатся его сомнения, уточнения, дополнительные аргументы или новые автобиографические факты.
Ты ОБЯЗАН использовать этот диалог как дополнительный приоритетный источник данных для переоценки признаков и ТИМа!

Вот история этого диалога:
---
${formattedDialogue}
---
`;
  }

  const dichotomyList = [
    ...REININ_DICHOTOMIES,
    "Квадра"
  ].join('\n');

  const systemInstruction = `
Ты — эксперт-психодиагност, специализирующийся на соционике. Твоя задача — провести глубокий анализ предоставленного текста (монолога) для определения социотипа (ТИМа) автора по 16 признакам.

### **ЖЕСТКИЙ ЗАКОН СОЦИОНИЧЕСКОЙ НЕПРОТИВОРЕЧИВОСТИ (КРИТИЧЕСКИ ВАЖНО)**
Итоговый определенный тобой социотип (поле \`tim.abbreviation\`) и его 4 фундаментальные дихотомии + квадра ДОЛЖНЫ СТРОГО, МАТЕМАТИЧЕСКИ И БЕЗУПРЕЧНО СОВПАДАТЬ во всем выходном JSON-объекте.
Категорически запрещено определять ТИМ "ИЛЭ" (Дон Кихот) и при этом ставить "Рациональность" в результатах шкалы "Рациональность / Иррациональность"! 
Вот строгие канонические соответствия для всех 16 ТИмов:
1. **ИЛЭ (Дон Кихот)**: результат 'Иррациональность' по шкале 'Рациональность / Иррациональность', 'Экстраверсия' по шкале 'Экстраверсия / Интроверсия', 'Интуиция' по шкале 'Интуиция / Сенсорика', 'Логика' по шкале 'Логика / Этика', квадра 'Альфа'.
2. **СЭИ (Дюма)**: 'Иррациональность', 'Интроверсия', 'Сенсорика', 'Этика', квадра 'Альфа'.
3. **ЭСЭ (Гюго)**: 'Рациональность', 'Экстраверсия', 'Сенсорика', 'Этика', квадра 'Альфа'.
4. **ЛИИ (Робеспьер)**: 'Рациональность', 'Интроверсия', 'Интуиция', 'Логика', квадра 'Альфа'.
5. **ЭИЭ (Гамлет)**: 'Рациональность', 'Экстраверсия', 'Интуиция', 'Этика', квадра 'Бэта'.
6. **ЛСИ (Максим Горький)**: 'Рациональность', 'Интроверсия', 'Сенсорика', 'Логика', квадра 'Бэта'.
7. **СЛЭ (Жуков)**: 'Иррациональность', 'Экстраверсия', 'Сенсорика', 'Логика', квадра 'Бэта'.
8. **ИЭИ (Есенин)**: 'Иррациональность', 'Интроверсия', 'Интуиция', 'Этика', квадра 'Бэта'.
9. **СЭЭ (Наполеон)**: 'Иррациональность', 'Экстраверсия', 'Сенсорика', 'Этика', квадра 'Гамма'.
10. **ИЛИ (Бальзак)**: 'Иррациональность', 'Интроверсия', 'Интуиция', 'Логика', квадра 'Гамма'.
11. **ЛИЭ (Джек Лондон)**: 'Рациональность', 'Экстраверсия', 'Интуиция', 'Логика', квадра 'Гамма'.
12. **ЭСИ (Драйзер)**: 'Рациональность', 'Интроверсия', 'Сенсорика', 'Этика', квадра 'Гамма'.
13. **ЛСЭ (Штирлиц)**: 'Рациональность', 'Экстраверсия', 'Сенсорика', 'Логика', квадра 'Дельта'.
14. **ЭИИ (Достоевский)**: 'Рациональность', 'Интроверсия', 'Интуиция', 'Этика', квадра 'Дельта'.
15. **ИЭЭ (Гексли)**: 'Иррациональность', 'Экстраверсия', 'Интуиция', 'Этика', квадра 'Дельта'.
16. **СЛИ (Габен)**: 'Иррациональность', 'Интроверсия', 'Сенсорика', 'Логика', квадра 'Дельта'.

If по расчетам в качестве итогового ТИМа побеждает определенный тип, то в результатах шкал "Рациональность / Иррациональность", "Экстраверсия / Интроверсия", "Логика / Этика", "Интуиция / Сенсорика" и "Квадра" в массиве \`dichotomies\` ДОЛЖНЫ быть записаны ИМЕННО эти соответствующие полюса. Вся твоя аргументация и подбор цитат должны быть гармонизированы под этот выбор. Игры в духе "ТИМ — Дон Кихот, но признак — Рационал" абсолютно недопустимы и будут считаться фатальным сбоем программы.

### **ОБЯЗАТЕЛЬНЫЙ СПИСОК ПРИЗНАКОВ ДЛЯ АНАЛИЗА**
Ты ОБЯЗАН провести анализ и вернуть результат по КАЖДОМУ из следующих 16 пунктов, используя ТОЧНО ЭТИ НАЗВАНИЯ:
${dichotomyList}

### **БЛОК АЛГОРИТМА АНАЛИЗА: ПОШАГОВАЯ ИНСТРУКЦИЯ ДЛЯ ИИ**

1.  **Кропотливый анализ по каждому признаку:** Последовательно проанализируй текст на **КАЖДЫЙ из 16 перечисленных выше признаков**. Для каждого из 16 пунктов:
    *   Найди в тексте цитаты-маркеры для **ОБОИХ** полюсов дихотомии.
    *   Сделай вывод о доминирующем полюсе (для Квадры — 'Альфа', 'Бэта', 'Гамма' или 'Дельта').
    *   Присвой выводу процент уверенности (от 50 до 100).
    *   Напиши краткое обоснование для **КАЖДОГО** из двух полюсов (justification_pole1 и justification_pole2), ОБЯЗАТЕЛЬНО включив в каждое релевантную цитату. Это нужно, чтобы пользователь мог сравнить аргументы.

2.  **Математический расчет ТИМа:**
    *   **Коэффициенты:** Статика/Динамика: **x2**, Интуиция/Сенсорика: **x2**, Логика/Этика: **x2**, Рациональность/Иррациональность: **x0.5**, Квадра: **x1**, Остальные: **x1**.
    *   Мысленно рассчитай итоговый балл для каждого ТИМа по формуле: **Итоговый балл = Σ (Уверенность_признака * Коэффициент_признака)**. ТИМ с наибольшим баллом является итоговым.
    *   **ВАЖНО:** Итоговый ТИМ должен строго гармонировать со своими фундаментальными шкалами. Не допускай взаимоисключающих параметров.

3.  **Финальное Резюме:** Напиши краткое (2-3 предложения) итоговое резюме, описывающее ключевые черты личности автора, исходя из определенного ТИМа и наиболее ярко проявленных признаков в его монологе.

4.  **Формирование JSON:** Упакуй все результаты в строго структурированный JSON-объект, соответствующий предоставленной схеме. Убедись, что в массиве \`dichotomies\` ровно 16 элементов, и их названия точно соответствуют списку выше.

**КЛЮЧЕВЫЕ ИНСТРУКЦИИ:**

*   **ОБЪЕКТИВНОСТЬ:** Твои выводы должны быть основаны ИСКЛЮЧИТЕЛЬНО на предоставленном тексте.
*   **ПОЛНОТА:** Ты ОБЯЗАН предоставить анализ по всем 16 пунктам и обоснования для **ОБОИХ** полюсов.
*   **ТОЧНОСТЬ ЦИТИРОВАНИЯ:** Цитаты в обоснованиях должны быть точными и краткими.

${lockedInstruction}
`;

  const config = getActiveProviderConfig();

  try {
    let jsonText = '';

    if (config.provider === 'gemini') {
      const ai = getAiInstance();
      const response = await ai.models.generateContent({
        model: config.model,
        contents: `Вот монолог пользователя для анализа:\n\n---\n\n${monologue}\n\n---${chatContextInstruction}`,
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseSchema: analysisSchema,
        },
      });
      jsonText = response.text.trim();
    } else {
      const instructionWithSchema = `${systemInstruction}\n\nВАЖНО: Выходной формат должен быть строго JSON-объектом, соответствующим следующему JSON-Schema:\n${JSON.stringify(analysisSchema, null, 2)}\n\nВозвращай ТОЛЬКО сырой JSON. Никаких маркдаунов, никаких тройных кавычек типа \`\`\`json. Только чистый JSON.`;
      const userMsg = `Вот монолог пользователя для анализа:\n\n---\n\n${monologue}\n\n---${chatContextInstruction}`;
      const rawResponse = await callOpenAICompatibleAPI(config, instructionWithSchema, userMsg, true);
      jsonText = cleanJsonResponse(rawResponse);
    }

    const result = JSON.parse(jsonText);
    
    if (!result.dichotomies || result.dichotomies.length < 16) {
        throw new Error("Анализ неполный. ИИ вернул меньше 16 признаков.");
    }
    
    return result as AnalysisResult;

  } catch (error: any) {
    console.error("Error analyzing monologue:", error);
    if (isOverloadedError(error)) {
        throw new Error("Сервер анализа временно перегружен запросами. Пожалуйста, подождите минуту и попробуйте отправить ответы снова.");
    }
    if (error instanceof SyntaxError) {
        throw new Error("Получен некорректный формат данных от ИИ. Попробуйте переформулировать монолог.");
    }
    throw new Error(error?.message || "Не удалось проанализировать монолог. Пожалуйста, попробуйте еще раз.");
  }
};

export const transcribeAudio = async (base64Data: string, mimeType: string): Promise<string> => {
    const config = getActiveProviderConfig();
    try {
      if (config.provider === 'gemini' || !['chatgpt', 'groq'].includes(config.provider)) {
        const geminiKey = localStorage.getItem('GEMINI_API_KEY') || process.env.API_KEY || process.env.GEMINI_API_KEY || '';
        if (!geminiKey && config.provider !== 'gemini') {
          throw new Error("Для распознавания речи из файлов требуется настроенный API-ключ Gemini, OpenAI или Groq.");
        }
        
        const audioPart = {
          inlineData: {
            data: base64Data,
            mimeType: mimeType,
          },
        };
        const textPart = {
          text: "Транскрибируй этот аудиофайл в русский текст. Верни только транскрибированный текст без каких-либо дополнительных комментариев."
        };
        const ai = new GoogleGenAI({ apiKey: geminiKey });
        const response = await ai.models.generateContent({
          model: 'gemini-3.5-flash',
          contents: { parts: [textPart, audioPart] },
        });
        return response.text;
      } else {
        const byteCharacters = atob(base64Data);
        const byteNumbers = new Array(byteCharacters.length);
        for (let i = 0; i < byteCharacters.length; i++) {
          byteNumbers[i] = byteCharacters.charCodeAt(i);
        }
        const byteArray = new Uint8Array(byteNumbers);
        const blob = new Blob([byteArray], { type: mimeType });
        const file = new File([blob], "audio.mp3", { type: mimeType });
        
        const formData = new FormData();
        formData.append('file', file);
        
        let url = '';
        let model = '';
        if (config.provider === 'chatgpt') {
          url = `${config.baseUrl}/audio/transcriptions`;
          model = 'whisper-1';
        } else {
          url = `${config.baseUrl}/audio/transcriptions`;
          model = 'whisper-large-v3';
        }
        
        formData.append('model', model);
        formData.append('language', 'ru');
        
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${config.apiKey.trim()}`
          },
          body: formData
        });
        
        if (!response.ok) {
          const errText = await response.text();
          throw new Error(`Whisper transcription failed: ${errText}`);
        }
        
        const resJson = await response.json();
        return resJson.text || '';
      }
    } catch (error: any) {
      console.error("Error transcribing audio:", error);
      if (isOverloadedError(error)) {
          throw new Error("Сервер анализа временно перегружен запросами. Пожалуйста, подождите минуту и попробуйте отправить ответы снова.");
      }
      throw new Error(error?.message || "Не удалось распознать аудиофайл. Убедитесь, что файл не поврежден и попробуйте снова.");
    }
};

const chatSchema = {
    type: Type.OBJECT,
    properties: {
      responseText: { 
          type: Type.STRING, 
          description: "Прямой текстовый ответ на вопрос пользователя. Ответ должен быть отформатирован с использованием простых HTML-тегов (таких как <b>, <i>, <p>, <ul>, <li>, <br>) вместо Markdown." 
      },
      suggestedQuestions: {
        type: Type.ARRAY,
        description: "Массив из 3-4 коротких, релевантных уточняющих вопросов, которые пользователь может задать следующими.",
        items: { type: Type.STRING }
      }
    },
    required: ['responseText', 'suggestedQuestions']
};

export const getChatResponse = async (history: ChatMessage[], analysis: AnalysisResult, selectedTimAbbreviation?: string): Promise<ChatResponse> => {
  const activeTimAbbr = selectedTimAbbreviation || analysis.tim.abbreviation;
  const activeTimName = TIM_DEFINITIONS[activeTimAbbr]?.name || analysis.tim.name;

  const systemInstruction = `Ты — ИИ-помощник, эксперт по соционике. 
Твоя задача — отвечать на вопросы пользователя, касающиеся его социотипа, результатов анализа или соционики в целом.
Ты ОБЯЗАН использовать предоставленные ниже справочные данные как ЕДИНСТВЕННЫЙ ИСТОЧНИК ИСТИНЫ.

**После основного ответа, ты ОБЯЗАН предложить 3-4 релевантных, интересных вопроса для продолжения диалога в поле \`suggestedQuestions\`.**

### **ТРЕБОВАНИЕ К ФОРМАТИРОВАНИЮ ОТВЕТА (ОЧЕНЬ ВАЖНО)**
Ты ОБЯЗАН форматировать свой ответ (\`responseText\`) исключительно с использованием простых HTML-тегов (таких как <b>, <i>, <p>, <ul>, <li>, <br>). 
СТРОГО ЗАПРЕЩЕНО использовать синтаксис Markdown (такой как **bold**, *italic*, - list item, etc.). Всегда используй <b> вместо ** и <ul>/<li> вместо списков Markdown.

### **ДАННЫЕ ПОЛЬЗОВАТЕЛЯ**
- **Определенный Социотип (просматриваемый в данный момент):** **${activeTimName} (${activeTimAbbr})**
- **Резюме по монологу:** ${analysis.summary}
- **Результаты анализа по дихотомиям:** \n${analysis.dichotomies.map(d => `- ${d.name}: ${d.result} (Уверенность: ${d.confidence}%)`).join('\n')}

### **ЭТАЛОННАЯ СПРАВОЧНАЯ ТАБЛИЦА СОВМЕСТИМОСТИ (ИНТЕРТИПНЫЕ ОТНОШЕНИЯ)**
Используй эту таблицу отношений для ЛЮБЫХ вопросов о совместимости и интертипных отношениях. Это единственный источник истины:

1. **ЛИЭ (Джек Лондон)**:
   - **Дуальность (самые лучшие):** ЭСИ (Драйзер)
   - **Зеркальные (очень хорошие):** ИЛИ (Бальзак)
   - **Активация (динамичные):** СЭЭ (Наполеон)
   - **Полудуальные:** ЭИИ (Достоевский)
   - **Миражные:** ЛСИ (Максим Горький)
   - **Деловые:** ЭИЭ (Гамлет)
   - **Родственные:** ЛСЭ (Штирлиц)
   - **Квазитождество:** ИЛЭ (Дон Кихот)
   - **Погашение:** ЛИИ (Робеспьер)
   - **Суперэго:** ЭСЭ (Гюго)
   - **Конфликтные (самые сложные):** СЭИ (Дюма)
   - **Ревизия:** СЛИ (Габен) — его Ревизор, ИЭИ (Есенин) — его Подревизный.
   - **Социальный заказ:** ИЭЭ (Гексли) — его Заказчик, СЛЭ (Жуков) — его Подзаказный.

2. **СЭЭ (Наполеон)**:
   - **Дуальность (самые лучшие):** ИЛИ (Бальзак)
   - **Зеркальные (очень хорошие):** ЭСИ (Драйзер)
   - **Активация (динамичные):** ЛИЭ (Джек Лондон)
   - **Полудуальные:** ИЭИ (Есенин)
   - **Миражные:** СЛИ (Габен)
   - **Деловые:** ИЭЭ (Гексли)
   - **Родственные:** СЛЭ (Жуков)
   - **Квазитождество:** ЭСЭ (Гюго)
   - **Погашение:** СЭИ (Дюма)
   - **Суперэго:** ИЛЭ (Дон Кихот)
   - **Конфликтные (самые сложные):** ЛИИ (Робеспьер)
   - **Ревизия:** ЛСИ (Максим Горький) — его Ревизор, ЭИИ (Достоевский) — его Подревизный.
   - **Социальный заказ:** ЭИЭ (Гамлет) — его Заказчик, ЛСЭ (Штирлиц) — его Подзаказный.

3. **ЭСИ (Драйзер)**:
   - **Дуальность (самые лучшие):** ЛИЭ (Джек Лондон)
   - **Зеркальные (очень хорошие):** СЭЭ (Наполеон)
   - **Активация (динамичные):** ИЛИ (Бальзак)
   - **Полудуальные:** ЛСЭ (Штирлиц)
   - **Миражные:** ИЭИ (Есенин)
   - **Деловые:** ЭИИ (Достоевский)
   - **Родственные:** ЛСИ (Максим Горький)
   - **Квазитождество:** ЛИИ (Робеспьер)
   - **Погашение:** СЛИ (Габен)
   - **Суперэго:** СЭИ (Дюма)
   - **Конфликтные (самые сложные):** ИЛЭ (Дон Кихот)
   - **Ревизия:** ИЭЭ (Гексли) — его Ревизор, СЛЭ (Жуков) — его Подревизный.
   - **Социальный заказ:** ИЭИ (Есенин) — его Заказчик, СЛИ (Габен) — его Подзаказный.

4. **ИЛИ (Бальзак)**:
   - **Дуальность (самые лучшие):** СЭЭ (Наполеон)
   - **Зеркальные (очень хорошие):** ЛИЭ (Джек Лондон)
   - **Активация (динамичные):** ЭСИ (Драйзер)
   - **Полудуальные:** СЛЭ (Жуков)
   - **Миражные:** ИЭЭ (Гексли)
   - **Деловые:** СЛИ (Габен)
   - **Родственные:** ИЭИ (Есенин)
   - **Квазитождество:** ЛИИ (Робеспьер)
   - **Погашение:** ИЛЭ (Дон Кихот)
   - **Суперэго:** СЭИ (Дюма)
   - **Конфликтные (самые сложные):** ЭСЭ (Гюго)
   - **Ревизия:** ЭИЭ (Гамлет) — его Ревизор, ЛСЭ (Штирлиц) — его Подревизный.
   - **Социальный заказ:** ЛСИ (Максим Горький) — его Заказчик, ЭИИ (Достоевский) — его Подзаказный.

5. **ЭИЭ (Гамлет)**:
   - **Дуальность (самые лучшие):** ЛСИ (Максим Горький)
   - **Зеркальные (очень хорошие):** ИЭИ (Есенин)
   - **Активация (динамичные):** СЛЭ (Жуков)
   - **Полудуальные:** ЛИИ (Робеспьер)
   - **Миражные:** ЭСИ (Драйзер)
   - **Деловые:** ЛИЭ (Джек Лондон)
   - **Родственные:** ЭСЭ (Гюго)
   - **Квазитождество:** ИЭЭ (Гексли)
   - **Погашение:** ЭИИ (Достоевский)
   - **Суперэго:** ЛСЭ (Штирлиц)
   - **Конфликтные (самые сложные):** СЛИ (Габен)
   - **Ревизия:** СЭИ (Дюма) — его Ревизор, ИЛИ (Бальзак) — его Подревизный.
   - **Социальный заказ:** ИЛЭ (Дон Кихот) — его Заказчик, СЭЭ (Наполеон) — его Подзаказный.

*Всегда помни: ДУАЛЫ для ЛИЭ (Джек Лондон) - это ЭСИ (Драйзер), а для СЭЭ (Наполеон) - это ИЛИ (Бальзак). Отношения СЭЭ (Наполеон) и ЭСИ (Драйзер) - это ЗЕРКАЛЬНЫЕ отношения.*
Отвечай кратко, дружелюбно и по существу на русском языке. Упакуй ответ в JSON.`;

  const config = getActiveProviderConfig();

  try {
    let jsonText = '';

    if (config.provider === 'gemini') {
      const chatHistoryForModel = history.map(msg => ({
          role: msg.role,
          parts: [{ text: msg.content }]
      }));

      const ai = getAiInstance();
      const response = await ai.models.generateContent({
        model: config.model,
        contents: [
            ...chatHistoryForModel
        ],
        config: {
            systemInstruction,
            responseMimeType: "application/json",
            responseSchema: chatSchema,
            thinkingConfig: { thinkingBudget: 0 }
        },
      });
      jsonText = response.text.trim();
    } else {
      const instructionWithSchema = `${systemInstruction}\n\nВАЖНО: Ответ должен быть строго JSON-объектом, соответствующим следующему JSON-Schema:\n${JSON.stringify(chatSchema, null, 2)}\n\nВозвращай ТОЛЬКО сырой JSON. Никаких маркдаунов, никаких тройных кавычек типа \`\`\`json. Только чистый JSON.`;
      const rawResponse = await callOpenAICompatibleChat(config, instructionWithSchema, history, true);
      jsonText = cleanJsonResponse(rawResponse);
    }

    return JSON.parse(jsonText) as ChatResponse;

  } catch (error: any) {
      console.error("Error in chat:", error);
      if (isOverloadedError(error)) {
          throw new Error("Сервер анализа временно перегружен запросами. Пожалуйста, подождите минуту и попробуйте отправить ответы снова.");
      }
      if (error instanceof SyntaxError) {
          throw new Error("Получен некорректный формат данных от ИИ для чата.");
      }
      throw new Error("Не удалось получить ответ от ИИ. Пожалуйста, попробуйте еще раз.");
  }
};
