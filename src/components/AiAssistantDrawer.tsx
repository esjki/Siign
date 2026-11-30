import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, Send, X, Bot, User, RefreshCw, MessageSquare, ShieldCheck, Zap } from 'lucide-react';
import { ScalpSignal, TechnicalIndicators, MarketNewsItem } from '../types';

interface AiAssistantDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  pairName: string;
  currentPrice: number;
  activeSignal: ScalpSignal | null;
  indicators: TechnicalIndicators | null;
  news: MarketNewsItem[];
}

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  content: string;
  timestamp: number;
}

export const AiAssistantDrawer: React.FC<AiAssistantDrawerProps> = ({
  isOpen,
  onClose,
  pairName,
  currentPrice,
  activeSignal,
  indicators,
  news,
}) => {
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'model',
      content: `سلام! من تحلیلگر هوشمند و مربی اسکلپ ۱ دقیقه‌ای شما هستم. 
من چارت زنده ${pairName} را با قیمت فعلی $${currentPrice}، وضعیت RSI، متحرک‌های EMA 9/21/50، خط VWAP و اخبار اخیر رصد می‌کنم.
چطور می‌توانم در معاملات ۱ دقیقه‌ای و حفظ سرمایه‌تان به شما کمک کنم؟`,
      timestamp: Date.now(),
    },
  ]);
  const [inputMessage, setInputMessage] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isLoading]);

  if (!isOpen) return null;

  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputMessage.trim();
    if (!text || isLoading) return;

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: text,
      timestamp: Date.now(),
    };

    setMessages(prev => [...prev, userMsg]);
    setInputMessage('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/gemini/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: text,
          pair: pairName,
          currentPrice,
          signal: activeSignal,
          indicators,
          chatHistory: messages.map(m => ({ role: m.role, content: m.content })),
        }),
      });

      const data = await response.json();
      if (data.success && data.reply) {
        setMessages(prev => [
          ...prev,
          {
            id: `model_${Date.now()}`,
            role: 'model',
            content: data.reply,
            timestamp: Date.now(),
          },
        ]);
      } else {
        setMessages(prev => [
          ...prev,
          {
            id: `model_err_${Date.now()}`,
            role: 'model',
            content: 'پاسخی از سمت هوش مصنوعی دریافت نشد یا خطایی رخ داد. لطفاً دوباره تلاش کنید.',
            timestamp: Date.now(),
          },
        ]);
      }
    } catch (err) {
      setMessages(prev => [
        ...prev,
        {
          id: `model_err_${Date.now()}`,
          role: 'model',
          content: 'خطا در ارتباط با سرور تحلیلگر جمینای.',
          timestamp: Date.now(),
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const quickPrompts = [
    'آیا این شکست کندلی ۱ دقیقه معتبر است یا فیک؟',
    'وضعیت حد ضرر و ریسک به ریوارد ستاپ فعلی چطور است؟',
    'آیا خبری هست که به اسکلپ ۱ دقیقه آسیب بزند؟',
    'تحلیل واگرایی در RSI و جایگاه VWAP چیست؟',
  ];

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="bg-[#141820] border-r border-[#2d3748] w-full max-w-md h-full flex flex-col shadow-2xl animate-in slide-in-from-right duration-300">
        
        {/* Drawer Header */}
        <div className="p-4 bg-[#1a202c] border-b border-[#2d3748] flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-[#141820] border border-[#2d3748] flex items-center justify-center text-[#4299e1]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-white">دستیار هوش مصنوعی Gemini</h3>
              <p className="text-[11px] text-[#a0aec0]">مشاوره لحظه‌ای اسکلپ و تحلیل اخبار {pairName}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 bg-[#141820] hover:bg-[#2d3748] text-[#a0aec0] hover:text-white border border-[#2d3748] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Live Context Strip */}
        <div className="bg-[#0f1115] px-4 py-2 border-b border-[#2d3748] flex items-center justify-between text-[11px] font-mono text-[#a0aec0]">
          <span>قیمت: <strong className="text-white">${currentPrice}</strong></span>
          <span>سیگنال: <strong className={activeSignal?.type?.includes('BUY') ? 'text-[#48bb78]' : 'text-[#f56565]'}>{activeSignal?.type || 'WAIT'}</strong></span>
          <span>RSI: <strong className="text-[#ecc94b]">{indicators?.rsi?.toFixed(1) || 50}</strong></span>
        </div>

        {/* Chat Messages Area */}
        <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-2.5 ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              {msg.role === 'model' && (
                <div className="w-7 h-7 bg-[#1a202c] border border-[#2d3748] flex items-center justify-center text-[#4299e1] shrink-0 mt-0.5">
                  <Bot className="w-4 h-4" />
                </div>
              )}

              <div
                className={`max-w-[85%] px-3.5 py-2.5 text-xs leading-relaxed ${
                  msg.role === 'user'
                    ? 'bg-[#48bb78] text-[#0f1115] font-semibold border border-[#38a169]'
                    : 'bg-[#1a202c] border border-[#2d3748] text-[#e2e8f0] whitespace-pre-line'
                }`}
              >
                {msg.content}
              </div>

              {msg.role === 'user' && (
                <div className="w-7 h-7 bg-[#1a202c] border border-[#2d3748] flex items-center justify-center text-white shrink-0 mt-0.5">
                  <User className="w-4 h-4" />
                </div>
              )}
            </div>
          ))}

          {isLoading && (
            <div className="flex gap-2.5 justify-start">
              <div className="w-7 h-7 bg-[#1a202c] border border-[#2d3748] flex items-center justify-center text-[#4299e1] shrink-0">
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              </div>
              <div className="bg-[#1a202c] border border-[#2d3748] px-3.5 py-2.5 text-xs text-[#a0aec0] flex items-center gap-2">
                <span>جمینای در حال پردازش شرایط چارت ۱ دقیقه است...</span>
              </div>
            </div>
          )}

          <div ref={chatEndRef} />
        </div>

        {/* Quick Question Chips */}
        <div className="px-3 py-2 bg-[#1a202c]/50 border-t border-[#2d3748] flex items-center gap-1.5 overflow-x-auto scrollbar-none">
          {quickPrompts.map((prompt, idx) => (
            <button
              key={idx}
              onClick={() => handleSendMessage(prompt)}
              className="px-2.5 py-1 bg-[#141820] hover:bg-[#0f1115] border border-[#2d3748] text-[10px] text-[#a0aec0] hover:text-white whitespace-nowrap transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>

        {/* Chat Input */}
        <div className="p-3 bg-[#1a202c] border-t border-[#2d3748]">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder="از هوش مصنوعی بپرسید (مثال: آیا وارد پوزیشن طلا شوم؟)..."
              className="flex-1 bg-[#0f1115] border border-[#2d3748] px-3 py-2 text-xs text-white placeholder-[#718096] focus:outline-none focus:border-[#48bb78] transition-colors"
            />
            <button
              type="submit"
              disabled={isLoading || !inputMessage.trim()}
              className="p-2 bg-[#48bb78] hover:bg-[#38a169] disabled:opacity-50 text-[#0f1115] font-black transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>

      </div>
    </div>
  );
};
