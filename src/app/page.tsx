'use client';

import Link from 'next/link';
import Navbar from '@/components/Navbar';
import GlobeOrbitAnimation from '@/components/GlobeOrbitAnimation';
import {
  Bot,
  Shield,
  Upload,
  HelpCircle,
  Building,
  Key,
  Globe2,
  Lock,
  ArrowRight,
  Clock,
  Sparkles,
  Play,
} from 'lucide-react';
import { useState } from 'react';

export default function Home() {
  const [activeFaq, setActiveFaq] = useState<number | null>(null);

  const faqs = [
    {
      q: 'What is Global Compliance Passport (GCP)?',
      a: 'GCP is a reusable trusted digital compliance identity platform for businesses. Rather than uploading incorporation certificates, tax proofs, and KYC documents separately to every bank, investor, and payment gateway, you verify them once with a trusted authority and share your pre-verified credentials securely.',
    },
    {
      q: 'Is this just another document storage system like Google Drive or DigiLocker?',
      a: 'No. GCP goes beyond storage. It parses your files using OCR and forensic checks, verifies statutory patterns, maps cross-border requirements (India, Singapore, USA, EU via RAG Advisor), and maintains a cryptographic W3C consent-sharing ledger so you can grant, time-limit, or revoke institutional access instantly.',
    },
    {
      q: 'How does the Step 1 Machine Authenticity Check work?',
      a: 'When you upload certificates (GST, PAN, COI, FSSAI, STPI), our forensic engine runs local OCR, binary PDF/image Error Level Analysis, statutory Mod-36 / Verhoeff checksums, CIN entity binding, and cross-company anti-duplicate checks before queuing authentic filings for Step 2 Admin Review.',
    },
    {
      q: 'Who performs the legal verification of documents?',
      a: "Machine forensics handles Step 1 authenticity screening, not legal certification. After Step 1 passes, a Trusted Compliance Authority admin visually inspects the original document side-by-side in Step 2 and signs your W3C Compliance Passport as 'VERIFIED'.",
    },
    {
      q: 'How secure is the document sharing mechanism?',
      a: 'Startups retain 100% ownership of their data. When an institution requests access, you choose what fields to disclose via time-bound T_share tokens, set explicit expiry timestamps, and revoke access anytime.',
    },
  ];

  return (
    <div className="min-h-screen flex flex-col relative z-0 bg-[#01020e] text-white">
      {/* Outer Fixed Canvas anchored below sticky h-16 navbar with exact far-left artwork edge hex */}
      <div
        className="fixed top-16 inset-x-0 bottom-0 -z-10 pointer-events-none select-none overflow-hidden flex items-center justify-end bg-[#01020e]"
        aria-hidden="true"
      >
        {/* Inner Aspect-Locked Stage locked to hero-bg.png native 1671:941 aspect ratio (R = 1.775770457) */}
        <div
          className="relative shrink-0"
          style={{
            width: 'min(100vw, calc((100dvh - 4rem) * 1.775770457))',
            height: 'min(calc(100dvh - 4rem), calc(100vw / 1.775770457))',
          }}
        >
          <img
            src="/hero-bg.png"
            alt=""
            className="block w-full h-full opacity-65"
          />
          <GlobeOrbitAnimation />
          {/* Gentle edge-seam blends so left wave & top/bottom right glow merge invisibly into #01020e */}
          <div className="absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#01020e] to-transparent" />
          <div className="absolute inset-x-0 top-0 h-3 bg-gradient-to-b from-[#01020e] to-transparent" />
          <div className="absolute inset-x-0 bottom-0 h-3 bg-gradient-to-t from-[#01020e] to-transparent" />
          {/* Uniform lightweight readability tint */}
          <div className="absolute inset-0 bg-[#01020e]/25" />
        </div>
      </div>

      <div className="relative z-10 flex flex-col min-h-screen bg-transparent">
        <Navbar surfaceClassName="bg-[#01020e]/85 border-b border-indigo-400/15" />

        {/* Hero Section */}
        <section className="relative pt-4 sm:pt-5 pb-10 px-4 sm:px-6 lg:px-8 min-h-[calc(100vh-4rem)] flex items-start justify-center bg-transparent">
          <div className="max-w-4xl mx-auto text-center space-y-6 sm:space-y-7 relative z-10 px-6 py-9 sm:py-10 rounded-3xl bg-[#060b19]/25 backdrop-blur-[4px] border border-sky-400/20 shadow-[0_8px_32px_rgba(1,2,14,0.3)]">
            <h1 className="text-5xl sm:text-6xl lg:text-7xl font-extrabold tracking-tight leading-tight text-white drop-shadow-[0_2px_16px_rgba(2,8,23,0.9)]">
              Global Compliance{' '}
              <span className="bg-gradient-to-r from-sky-300 via-cyan-200 to-indigo-300 bg-clip-text text-transparent">
                Passport
              </span>
            </h1>

            <p className="max-w-2xl mx-auto text-base sm:text-lg text-slate-100 font-medium leading-relaxed drop-shadow-[0_2px_10px_rgba(1,2,14,0.9)]">
              A unified digital compliance blueprint for startups and businesses to build trust and unlock global opportunities. Upload once, verify through a trusted authority, and share cryptographically.
            </p>

            <div className="flex flex-wrap justify-center items-center gap-4 pt-1">
              <Link
                href="/signup"
                className="inline-flex items-center justify-center px-7 h-12 text-base font-bold text-slate-950 bg-sky-300 hover:bg-sky-200 rounded-2xl transition-colors shadow-lg shadow-sky-500/20"
              >
                Create Your Passport
                <ArrowRight className="ml-2 h-4 w-4" />
              </Link>
              <a
                href="#how-it-works"
                className="inline-flex items-center justify-center px-7 h-12 text-base font-bold border border-sky-400/35 bg-[#041028]/70 hover:bg-[#07183a]/85 rounded-2xl transition-colors text-sky-100"
              >
                <Play className="mr-2 h-4 w-4 fill-sky-200 text-sky-200" />
                Working
              </a>
            </div>
          </div>
        </section>

        {/* How It Works Section */}
        <section id="how-it-works" className="py-20 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto w-full bg-transparent">
          <div className="text-center space-y-3 mb-14">
            <h2 className="text-sm font-bold text-sky-300 tracking-widest uppercase font-mono">
              01 // The Lifecycle
            </h2>
            <p className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
              How It Works
            </p>
            <p className="text-base text-slate-200 max-w-xl mx-auto">
              GCP bridges the verification gap between startups and institutions in 4 transparent steps.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
            <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-4">
              <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-400/35 flex items-center justify-center text-sky-300 font-mono font-bold text-lg">
                01
              </div>
              <h3 className="text-base font-bold text-white">Upload Documents</h3>
              <p className="text-sm text-slate-200 leading-relaxed">
                Upload incorporation files, GST registration certificates, PAN, FSSAI, and KYC scans directly into your workspace.
              </p>
            </div>

            <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-4">
              <div className="w-11 h-11 rounded-xl bg-cyan-500/15 border border-cyan-400/35 flex items-center justify-center text-cyan-300 font-mono font-bold text-lg">
                02
              </div>
              <h3 className="text-base font-bold text-white">Step 1 Forensics &amp; OCR</h3>
              <p className="text-sm text-slate-200 leading-relaxed">
                FastAPI forensics verifies magic bytes, image pixel ELA, Mod-36/Verhoeff checksums, and duplicate prevention.
              </p>
            </div>

            <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-4">
              <div className="w-11 h-11 rounded-xl bg-indigo-500/15 border border-indigo-400/35 flex items-center justify-center text-indigo-300 font-mono font-bold text-lg">
                03
              </div>
              <h3 className="text-base font-bold text-white">Step 2 Admin Approval</h3>
              <p className="text-sm text-slate-200 leading-relaxed">
                Trusted compliance authorities visually inspect original scans side-by-side and issue your signed W3C Compliance Passport.
              </p>
            </div>

            <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-4">
              <div className="w-11 h-11 rounded-xl bg-emerald-500/15 border border-emerald-400/35 flex items-center justify-center text-emerald-300 font-mono font-bold text-lg">
                04
              </div>
              <h3 className="text-base font-bold text-white">Selective Sharing</h3>
              <p className="text-sm text-slate-200 leading-relaxed">
                Banks and investors inspect time-bound T_share disclosure tokens, and you revoke institutional access anytime.
              </p>
            </div>
          </div>
        </section>

        {/* Features Grid */}
        <section
          id="features"
          className="py-20 bg-transparent border-y border-indigo-400/15 px-4 sm:px-6 lg:px-8"
        >
          <div className="max-w-7xl mx-auto">
            <div className="text-center space-y-3 mb-14">
              <h2 className="text-sm font-bold text-sky-300 tracking-widest uppercase font-mono">
                02 // Core Capabilities
              </h2>
              <p className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                Built for Institutional Trust
              </p>
              <p className="text-base text-slate-200 max-w-xl mx-auto">
                Everything needed to verify corporate identity cleanly across borders without repeated friction.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Upload className="h-6 w-6 text-sky-300" />
                <h4 className="text-base font-bold text-white">CIN-Driven Upload Checklist</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Automatically maps 21-char Indian CIN codes to required Incorporation, Tax, GST, FSSAI, or STPI certificate uploads.
                </p>
              </div>
              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Sparkles className="h-6 w-6 text-cyan-300" />
                <h4 className="text-base font-bold text-white">6-Stage Forensic Engine</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Combines RapidOCR extraction with PDF metadata checks, JPEG Error Level Analysis, and strict statutory checksums.
                </p>
              </div>
              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Shield className="h-6 w-6 text-emerald-300" />
                <h4 className="text-base font-bold text-white">W3C Verifiable Passport</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Issues cryptographically signed RSA-PSS-2048 JSON-LD credentials verified in under 15 milliseconds.
                </p>
              </div>
              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Key className="h-6 w-6 text-indigo-300" />
                <h4 className="text-base font-bold text-white">Time-Bound T_share Consent</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Startups disclose exact whitelisted fields with cryptographic expiry timestamps and instant revocation.
                </p>
              </div>
              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Bot className="h-6 w-6 text-amber-300" />
                <h4 className="text-base font-bold text-white">Multi-Jurisdiction Rules Engine</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Deterministic compliance mapping across India (MCA/RBI), Singapore (ACRA/MAS), USA (SEC), and EU (GDPR/MiCA).
                </p>
              </div>
              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Globe2 className="h-6 w-6 text-sky-300" />
                <h4 className="text-base font-bold text-white">Multi-Role Console</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Purpose-built portals for Startups, Verifying Banks/Institutions, and Trusted Compliance Authority Admins.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture Blueprint Topology Diagram */}
        <section className="py-20 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto w-full bg-transparent">
          <div className="text-center space-y-3 mb-12">
            <h2 className="text-sm font-bold text-sky-300 tracking-widest uppercase font-mono">
              03 // System Blueprint
            </h2>
            <p className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              The Trust Infrastructure
            </p>
          </div>

          <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 rounded-3xl p-8 space-y-8">
            <div className="flex flex-col md:flex-row items-center justify-between gap-6">
              <div className="space-y-4 max-w-sm">
                <div className="bg-sky-500/15 border border-sky-400/35 px-3 py-1 rounded-full text-sm font-mono font-bold text-sky-200 inline-block">
                  Security Ledger Blueprint
                </div>
                <h4 className="text-2xl font-bold text-white">One Upload. Endless Verifications.</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  The Compliance Passport acts as a verifiable cryptographic proof layer. Institutions verify signed W3C credentials and audit timestamps directly without duplicating raw document scans.
                </p>
              </div>

              {/* Blueprint Schematic Box */}
              <div className="flex-1 w-full max-w-md bg-[#020817]/90 rounded-2xl border border-sky-400/30 p-6 space-y-4 text-sm font-mono">
                <div className="flex justify-between items-center text-xs text-sky-300/80 border-b border-sky-400/20 pb-2">
                  <span>BLUEPRINT VERIFICATION FLOW</span>
                  <span>PROTOCOL: W3C VC v1.1</span>
                </div>

                <div className="flex justify-between items-center bg-[#06142e]/80 p-2.5 rounded-lg border border-sky-400/20">
                  <span className="text-sky-300 flex items-center">
                    <Building className="h-3.5 w-3.5 mr-1.5" /> Startup Filings
                  </span>
                  <span className="text-slate-300">Images / PDFs</span>
                </div>

                <div className="flex justify-center text-sky-400/60">
                  <ArrowRight className="h-4 w-4 rotate-90" />
                </div>

                <div className="flex justify-between items-center bg-[#06142e]/80 p-2.5 rounded-lg border border-sky-400/20">
                  <span className="text-cyan-300 flex items-center">
                    <Sparkles className="h-3.5 w-3.5 mr-1.5" /> Step 1 Forensics + Step 2 Visual
                  </span>
                  <span className="text-emerald-300">Authenticated</span>
                </div>

                <div className="flex justify-center text-sky-400/60">
                  <ArrowRight className="h-4 w-4 rotate-90" />
                </div>

                <div className="flex justify-between items-center bg-[#06142e]/80 p-2.5 rounded-lg border border-emerald-400/35">
                  <span className="text-emerald-300 flex items-center">
                    <Shield className="h-3.5 w-3.5 mr-1.5" /> Compliance Passport
                  </span>
                  <span className="bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 rounded text-xs text-emerald-200 font-bold">
                    VERIFIED PASSPORT
                  </span>
                </div>

                <div className="flex justify-center text-sky-400/60">
                  <ArrowRight className="h-4 w-4 rotate-90" />
                </div>

                <div className="grid grid-cols-3 gap-2">
                  <div className="bg-[#06142e]/60 p-2 rounded text-center border border-sky-400/20 text-xs text-slate-200">
                    Partner Banks
                  </div>
                  <div className="bg-[#06142e]/60 p-2 rounded text-center border border-sky-400/20 text-xs text-slate-200">
                    VC Investors
                  </div>
                  <div className="bg-[#06142e]/60 p-2 rounded text-center border border-sky-400/20 text-xs text-slate-200">
                    Regulators
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Benefits Section */}
        <section
          id="benefits"
          className="py-20 bg-transparent border-y border-indigo-400/15 px-4 sm:px-6 lg:px-8"
        >
          <div className="max-w-7xl mx-auto">
            <div className="text-center space-y-3 mb-14">
              <h2 className="text-sm font-bold text-sky-300 tracking-widest uppercase font-mono">
                04 // Value Proposal
              </h2>
              <p className="text-4xl sm:text-5xl font-extrabold tracking-tight text-white">
                The GCP Advantage
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Clock className="h-8 w-8 text-sky-300" />
                <h4 className="text-base font-bold text-white">Save 90% Onboarding Time</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Cut corporate account opening times down from weeks to minutes by sharing signed verification proofs instead of repeating manual KYB reviews.
                </p>
              </div>

              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Lock className="h-8 w-8 text-cyan-300" />
                <h4 className="text-base font-bold text-white">Complete Data Custody</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Keep full custody of original startup credentials and revoke third-party access grants dynamically in real time.
                </p>
              </div>

              <div className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 p-6 rounded-2xl space-y-3">
                <Globe2 className="h-8 w-8 text-emerald-300" />
                <h4 className="text-base font-bold text-white">Seamless Global Expansion</h4>
                <p className="text-sm text-slate-200 leading-relaxed">
                  Map regulatory obligations across India, Singapore, USA, and the European Union cleanly before onboarding.
                </p>
              </div>
            </div>
          </div>
        </section>

        {/* FAQ Section */}
        <section
          id="faq"
          className="py-20 px-4 sm:px-6 lg:px-8 max-w-4xl mx-auto w-full bg-transparent"
        >
          <div className="text-center space-y-3 mb-12">
            <h2 className="text-sm font-bold text-sky-300 tracking-widest uppercase font-mono">
              05 // Knowledge Base
            </h2>
            <p className="text-3xl sm:text-4xl font-extrabold tracking-tight text-white">
              Frequently Asked Questions
            </p>
          </div>

          <div className="space-y-4">
            {faqs.map((faq, index) => {
              const isOpen = activeFaq === index;
              return (
                <div
                  key={index}
                  className="bg-[#060b19]/70 backdrop-blur-md border border-indigo-400/15 rounded-2xl overflow-hidden transition-colors"
                >
                  <button
                    onClick={() => setActiveFaq(isOpen ? null : index)}
                    className="w-full flex justify-between items-center p-5 text-left text-base font-bold text-white hover:bg-sky-500/10"
                  >
                    <span>{faq.q}</span>
                    <HelpCircle
                      className={`h-4 w-4 text-sky-300 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="p-5 pt-0 text-sm text-slate-200 leading-relaxed border-t border-indigo-400/15">
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </section>

        {/* Footer */}
        <footer className="mt-auto border-t border-indigo-400/15 py-8 px-4 sm:px-6 lg:px-8 bg-[#060b19]/65 backdrop-blur-md">
          <div className="max-w-7xl mx-auto flex flex-col md:flex-row items-center justify-between gap-4 text-sm text-slate-300">
            <div className="flex items-center space-x-2">
              <Shield className="h-4 w-4 text-sky-300" />
              <span className="font-bold text-white">Global Compliance Passport</span>
            </div>
            <p>© 2026 GCP Platforms Inc. Built for trusted corporate identities.</p>
            <div className="flex space-x-4">
              <a href="#features" className="hover:text-white">
                Features
              </a>
              <a href="#how-it-works" className="hover:text-white">
                How It Works
              </a>
              <Link href="/verify" className="hover:text-white">
                Auditor Verify
              </Link>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
}
