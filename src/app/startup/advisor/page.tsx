'use client';

import { useState, useRef, useEffect } from 'react';
import { useAuth } from '@/context/AppContext';
import MultiJurisdictionalAuditRunner from '@/components/MultiJurisdictionalAuditRunner';
import {
  Bot,
  User,
  Send,
  Loader2,
  Globe2,
  AlertTriangle,
  CheckCircle,
  HelpCircle,
  ShieldCheck
} from 'lucide-react';
import { toast } from 'sonner';

interface Message {
  role: 'user' | 'assistant';
  content: string;
  advisorData?: {
    country: string;
    availableDocs: string[];
    missingDocs: string[];
    readinessStatus: 'VERIFIED' | 'ACTION_REQUIRED';
    verifiedDocumentsSummary: string;
    nextSteps: string[];
  };
}

const PRESET_QUERIES = [
  { label: 'India (MCA / FEMA) 🇮🇳', text: 'What are the MCA CIN, DIN, and RBI/FEMA Form FC-GPR rules for India?' },
  { label: 'Singapore (ACRA / MAS) 🇸🇬', text: 'How do I fulfill ACRA UEN and MAS PSA compliance to expand to Singapore?' },
  { label: 'USA (IRS / SEC Reg D) 🇺🇸', text: 'What is required for IRS EIN and SEC Form D / Regulation D compliance in USA?' },
  { label: 'European Union (GDPR / MiCA) 🇪🇺', text: 'I want to expand to the European Union. What are the GDPR DPO and MiCA Article 6 rules?' },
];

export default function StartupAdvisor() {
  const { user } = useAuth();
  const [activeView, setActiveView] = useState<'runner' | 'chat'>('runner');
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      content: `Hello! I am your **AI Compliance Advisor**. 

I can query our **Global Compliance Knowledge Base** and deterministic rules engine to audit your current verified Compliance Passport across our 4 core jurisdictions: **India (IN), Singapore (SG), USA (US), and European Union (EU)**.

Ask me a question or click one of the suggestions below to analyze compliance gaps.`,
    },
  ]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Auto scroll chat
  useEffect(() => {
    scrollRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSend = async (textToSend: string) => {
    if (!textToSend.trim()) return;

    // Add user message
    const userMsg: Message = { role: 'user', content: textToSend };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const response = await fetch('/api/advisor', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: textToSend }),
      });

      if (response.ok) {
        const data = await response.json();
        
        // Add assistant message
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content: data.answer,
            advisorData: data.country
              ? {
                  country: data.country,
                  availableDocs: data.availableDocs,
                  missingDocs: data.missingDocs,
                  readinessStatus: data.readinessStatus || 'ACTION_REQUIRED',
                  verifiedDocumentsSummary:
                    data.verifiedDocumentsSummary ||
                    `${data.availableDocs?.length || 0} of ${
                      (data.availableDocs?.length || 0) + (data.missingDocs?.length || 0)
                    } Required Documents Verified`,
                  nextSteps: data.nextSteps,
                }
              : undefined,
          },
        ]);
      } else {
        const err = await response.json();
        throw new Error(err.message || 'Advisor error');
      }
    } catch (error: any) {
      toast.error(error.message || 'Connection to Advisor failed');
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: 'I encountered an error trying to process your compliance audit request. Please verify the target country query and try again.',
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6 flex flex-col min-h-[calc(100vh-100px)]">
      {/* Title & Mode Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 shrink-0">
        <div className="space-y-1">
          <h1 className="text-3xl font-extrabold tracking-tight">
            Multi-Jurisdictional Audit & Advisor
          </h1>
          <p className="text-sm text-muted-foreground font-medium">
            Deterministic regulatory rules engine (Situations 1–3) & RAG expansion advisor across IN, SG, US, and EU
          </p>
        </div>

        <div className="inline-flex items-center p-1 rounded-2xl glass-card shrink-0">
          <button
            type="button"
            onClick={() => setActiveView('runner')}
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-1.5 ${
              activeView === 'runner'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Audit Runner (Situations 1–3)</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveView('chat')}
            className={`px-4 py-2 rounded-xl text-sm font-bold transition-all flex items-center gap-1.5 ${
              activeView === 'chat'
                ? 'bg-primary text-primary-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>RAG Advisor Chat</span>
          </button>
        </div>
      </div>

      {activeView === 'runner' ? (
        <MultiJurisdictionalAuditRunner />
      ) : (
        <>
          {/* Suggestion Chips */}
      <div className="flex flex-wrap gap-2.5 shrink-0">
        {PRESET_QUERIES.map((q) => (
          <button
            key={q.label}
            onClick={() => handleSend(q.text)}
            disabled={loading}
            className="text-sm glass-card glass-card-interactive rounded-xl px-3 py-2 font-semibold text-slate-200 flex items-center space-x-1.5"
          >
            <HelpCircle className="h-3.5 w-3.5 text-primary" />
            <span>{q.label}</span>
          </button>
        ))}
      </div>

      {/* Chat Conversation Area */}
      <div className="flex-1 min-h-0 glass-card rounded-3xl p-4 md:p-6 flex flex-col justify-between">
        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto space-y-6 pr-2">
          {messages.map((m, idx) => {
            const isAI = m.role === 'assistant';
            return (
              <div key={idx} className="space-y-3">
                {/* Chat Bubble */}
                <div className={`flex items-start gap-3.5 ${isAI ? 'justify-start' : 'justify-end'}`}>
                  {isAI && (
                    <div className="h-8 w-8 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center text-primary shrink-0">
                      <Bot className="h-4.5 w-4.5" />
                    </div>
                  )}

                  <div className={`p-4 rounded-3xl max-w-xl text-sm leading-relaxed ${
                    isAI
                      ? 'bg-card/60 border border-border/40 text-foreground'
                      : 'bg-primary text-primary-foreground font-medium ml-12'
                  }`}>
                    {/* Simplified markdown parser for bold and lists */}
                    <div className="space-y-2 whitespace-pre-wrap">
                      {m.content.split('\n').map((para, pIdx) => {
                        let parsed = para;
                        
                        // Parse bold **text**
                        const boldRegex = /\*\*(.*?)\*\*/g;
                        const parts = [];
                        let lastIndex = 0;
                        let match;
                        
                        while ((match = boldRegex.exec(parsed)) !== null) {
                          if (match.index > lastIndex) {
                            parts.push(parsed.substring(lastIndex, match.index));
                          }
                          parts.push(<strong key={match.index} className="font-bold text-foreground dark:text-white">{match[1]}</strong>);
                          lastIndex = boldRegex.lastIndex;
                        }
                        if (lastIndex < parsed.length) {
                          parts.push(parsed.substring(lastIndex));
                        }

                        const contentElement = parts.length > 0 ? parts : parsed;

                        if (para.startsWith('###')) {
                          return <h4 key={pIdx} className="text-base font-extrabold text-foreground mt-4 pb-1 border-b border-border/20">{para.replace('###', '')}</h4>;
                        }
                        if (para.startsWith('* **')) {
                          return <p key={pIdx} className="pl-4 list-item">{contentElement}</p>;
                        }
                        if (para.startsWith('* ')) {
                          return <p key={pIdx} className="pl-4 list-item">{contentElement}</p>;
                        }
                        if (/^\d+\./.test(para)) {
                          return <p key={pIdx} className="pl-4">{contentElement}</p>;
                        }
                        return <p key={pIdx}>{contentElement}</p>;
                      })}
                    </div>
                  </div>

                  {!isAI && (
                    <div className="h-8 w-8 rounded-xl bg-zinc-800 flex items-center justify-center text-zinc-300 shrink-0">
                      <User className="h-4.5 w-4.5" />
                    </div>
                  )}
                </div>

                {/* Structured RAG Match Cards */}
                {isAI && m.advisorData && (
                  <div className="pl-12 grid grid-cols-1 md:grid-cols-2 gap-4 max-w-2xl animate-in fade-in zoom-in-95 duration-300">
                    {/* Verification Readiness Card */}
                    <div className="glass-card rounded-3xl p-4 space-y-3.5">
                      <div className="flex justify-between items-center">
                        <span className="text-xs text-zinc-500 uppercase font-semibold">Jurisdiction Verification</span>
                        <Globe2 className="h-4 w-4 text-indigo-400" />
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`text-sm font-extrabold px-3 py-1 rounded-full border ${
                            m.advisorData.readinessStatus === 'VERIFIED'
                              ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                              : 'bg-amber-500/15 border-amber-500/30 text-amber-400'
                          }`}
                        >
                          {m.advisorData.readinessStatus === 'VERIFIED'
                            ? '✓ VERIFIED'
                            : 'ACTION REQUIRED'}
                        </span>
                      </div>
                      <p className="text-[13px] text-muted-foreground leading-normal">
                        {m.advisorData.verifiedDocumentsSummary} for <strong>{m.advisorData.country}</strong>.
                      </p>
                    </div>

                    {/* Gaps Checklist */}
                    <div className="bg-card/40 border border-border/40 rounded-3xl p-4 space-y-3">
                      <span className="text-xs text-zinc-500 uppercase font-semibold">Document Gap Analysis</span>
                      <div className="space-y-1.5 text-xs leading-tight">
                        {m.advisorData.availableDocs.map((doc) => (
                          <div key={doc} className="flex items-center space-x-1.5 text-emerald-400 font-medium">
                            <CheckCircle className="h-3 w-3" />
                            <span>{doc} (Verified)</span>
                          </div>
                        ))}
                        {m.advisorData.missingDocs.map((doc) => (
                          <div key={doc} className="flex items-center space-x-1.5 text-amber-500 font-semibold">
                            <AlertTriangle className="h-3 w-3" />
                            <span>{doc} (Missing)</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {loading && (
            <div className="flex items-start gap-3.5">
              <div className="h-8 w-8 rounded-xl bg-primary/20 border border-primary/30 flex items-center justify-center text-primary shrink-0">
                <Bot className="h-4.5 w-4.5" />
              </div>
              <div className="p-4 rounded-3xl bg-card/60 border border-border/40 text-sm flex items-center text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin mr-2 text-primary" />
                Querying compliance knowledge base...
              </div>
            </div>
          )}
          <div ref={scrollRef} />
        </div>

        {/* Input Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend(input);
          }}
          className="mt-4 flex gap-2 border-t border-border/40 pt-4 shrink-0"
        >
          <input
            type="text"
            required
            disabled={loading}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Type a compliance query, e.g. 'What documents are required to expand to UAE?'"
            className="flex-1 text-sm rounded-xl border border-border bg-zinc-950/40 px-4 py-3 outline-none focus:border-primary text-foreground disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            className="inline-flex items-center justify-center bg-primary hover:bg-primary/95 text-primary-foreground rounded-xl w-11 h-11 shrink-0 transition-colors disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
          </button>
        </form>
      </div>
        </>
      )}
    </div>
  );
}
