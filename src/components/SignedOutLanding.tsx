import { GoogleSignInButton } from './GoogleSignInButton';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice?: string | null;
}

export function SignedOutLanding({ onSignIn, isSigningIn, notice }: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-[#faf8f7] flex flex-col">
      <div className="w-full bg-[#efa4a9] border-b border-[#e39399] px-6 py-8 flex items-center justify-center">
        <img
          src="/assets/aistudio/Soie_Logo_b0c116bc.png"
          alt="SOIE SWA"
          referrerPolicy="no-referrer"
          className="h-16 sm:h-20 w-auto object-contain select-none"
          draggable={false}
        />
      </div>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-sm bg-white border border-[#e7e0df] rounded-lg p-8 text-center space-y-5 shadow-xs">
          <h1
            className="text-2xl font-bold text-[#363333] tracking-tight"
            style={{ fontFamily: 'var(--font-display)' }}
          >
            Product Finalisation Form
          </h1>

          <div className="flex justify-center">
            <GoogleSignInButton
              onClick={onSignIn}
              disabled={isSigningIn}
              label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
            />
          </div>

          {notice && (
            <p className="text-xs text-[#912018] leading-relaxed" role="alert">
              {notice}
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
