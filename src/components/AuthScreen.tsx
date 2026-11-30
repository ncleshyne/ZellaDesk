import { useState } from 'react';
import { Clock, ShieldCheck } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { BrandLogo } from './BrandLogo';
import { Button } from './ui/Primitives';

interface AuthScreenProps {
  onContinueAsGuest: () => void;
}

export function AuthScreen({ onContinueAsGuest }: AuthScreenProps) {
  const [signingIn, setSigningIn] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSignIn = async () => {
    setSigningIn(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err) {
      const msg = (err as Error).message || 'Unable to sign in with Google.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
      }
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F1E9F6] text-[#241E2B] flex items-center justify-center p-5">
      <div className="max-w-md w-full bg-[#FCF9FD] border border-[#241E2B]/18 rounded-2xl p-8 shadow-[0_8px_32px_rgba(36,30,43,0.06)] space-y-6">
        <BrandLogo size="lg" />

        <div className="space-y-2">
          <h1 className="font-heading text-2xl tracking-[0.01em] text-[#241E2B]">
            Sync your trading ledger across devices
          </h1>
          <p className="text-xs text-[#564E63] leading-relaxed">
            Sign in with Google to save your MT5 CSV imports, Martingale execution baskets, playbooks, and daily journals permanently in Cloud Firestore.
          </p>
        </div>

        {error && (
          <div className="bg-[#FDDEE4] border border-[#DFADB6] rounded-xl px-3.5 py-2.5 text-xs text-[#A93B4E]">
            {error}
          </div>
        )}

        <div className="space-y-3">
          <Button
            variant="primary"
            size="md"
            onClick={handleSignIn}
            disabled={signingIn}
            className="w-full justify-center py-3 text-xs"
          >
            <span>{signingIn ? 'Signing in...' : 'Continue with Google'}</span>
          </Button>

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-[#241E2B]/12" />
            <span className="text-[11px] uppercase tracking-wider text-[#6E657C]">or</span>
            <div className="h-px flex-1 bg-[#241E2B]/12" />
          </div>

          <Button
            variant="secondary"
            size="md"
            onClick={onContinueAsGuest}
            disabled={signingIn}
            className="w-full justify-center py-2.5 text-xs"
          >
            <span>Continue as Guest</span>
          </Button>
        </div>

        <div className="space-y-2 pt-2 border-t border-[#241E2B]/10 text-[11px] text-[#564E63]">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-[#1D6B4B] shrink-0" />
            <span>Google accounts stay private and saved across sessions.</span>
          </div>
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#6E657C] shrink-0" />
            <span>Guest sessions stay in memory only and erase automatically when you close or refresh the page.</span>
          </div>
        </div>
      </div>
    </div>
  );
}
