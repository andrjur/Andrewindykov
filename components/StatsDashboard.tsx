import React, { useState } from 'react';
import { BarChart2, RefreshCw } from 'lucide-react';

export const StatsDashboard: React.FC = () => {
  const shareUrl = 'https://cloud.umami.is/share/5G5wbs30S6KU6PQn';
  const [refreshKey, setRefreshKey] = useState(0);
  const [isRefreshing, setIsRefreshing] = useState(false);

  const handleRefresh = () => {
    setIsRefreshing(true);
    setRefreshKey(prev => prev + 1);
    setTimeout(() => {
      setIsRefreshing(false);
    }, 800);
  };

  return (
    <div className="bg-brand-surface p-6 rounded-2xl border border-brand-primary/10 shadow-sm animate-fade-in text-left max-w-6xl mx-auto w-full">
      {/* Header section with refresh button */}
      <div className="flex justify-between items-center gap-4 mb-6 pb-4 border-b border-brand-primary/10">
        <div>
          <h2 className="text-xl font-bold text-brand-primary font-serif flex items-center gap-2">
            <BarChart2 className="w-5 h-5 text-brand-secondary" />
            <span>Статистика использования</span>
          </h2>
          <p className="text-xs text-brand-text-secondary mt-1 font-sans">
            Анализ активности, популярности разделов и взаимодействия пользователей в реальном времени.
          </p>
        </div>
        <button
          onClick={handleRefresh}
          disabled={isRefreshing}
          className="flex items-center gap-1.5 px-3 py-1.5 bg-brand-primary/5 hover:bg-brand-primary/10 text-brand-primary hover:text-brand-secondary transition-all duration-300 rounded-lg text-xs font-bold border border-brand-primary/10 cursor-pointer disabled:opacity-50"
          title="Обновить данные статистики"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
          <span>Обновить</span>
        </button>
      </div>

      {/* Embed of Iframe with dynamic key and cache-busting timestamp to force browser update */}
      <div className="relative w-full h-[650px] bg-brand-surface rounded-xl border border-brand-primary/10 shadow-inner overflow-hidden">
        <iframe
          key={refreshKey}
          src={`${shareUrl}?_t=${Date.now() + refreshKey}`}
          title="Usage Analytics"
          className="absolute inset-0 w-full h-full border-none"
          allowFullScreen
          referrerPolicy="no-referrer"
        />
      </div>
    </div>
  );
};
