import { GoogleSignInButton } from './GoogleSignInButton';
import { SoieHeaderBanner } from './SoieHeaderBanner';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice?: string | null;
}

export function SignedOutLanding({ onSignIn, isSigningIn, notice }: SignedOutLandingProps) {
  return (
    <div className="min-h-screen bg-[#faf8f7] flex flex-col">
      <SoieHeaderBanner subtitle="Garment specification sign-off and manufacturing approvals" />

      <main className="flex-1 max-w-5xl w-full mx-auto px-6 py-12 sm:py-16">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
          <div className="lg:col-span-7 flex flex-col justify-center">
            <h2
              className="text-3xl sm:text-4xl font-semibold text-[#363333] tracking-tight text-balance leading-tight"
              style={{ fontFamily: 'var(--font-display)' }}
            >
              Create shareable approval links before production begins
            </h2>
            <p className="mt-4 text-base text-[#5b5555] leading-relaxed max-w-xl">
              Upload garment photos, PO numbers, and specification questions once. Share a
              read-only link with customers or merchandisers so they can review each item,
              record reasons and tentative launch colours, sign digitally, lock their feedback,
              and download a print-ready PDF record.
            </p>

            <div className="mt-8 space-y-3 text-sm text-[#4e4848] border-t border-[#e7e0df] pt-6 max-w-xl">
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#9b4b54] tabular-nums shrink-0">01</span>
                <span>Add PO details, design reference files, and garment spec photos.</span>
              </div>
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#9b4b54] tabular-nums shrink-0">02</span>
                <span>Generate a read-only link—viewers cannot alter photos or submitted feedback.</span>
              </div>
              <div className="flex items-baseline gap-3">
                <span className="font-mono text-xs text-[#9b4b54] tabular-nums shrink-0">03</span>
                <span>Track locked approvals, download PDFs, and export or sync to Google Sheets.</span>
              </div>
            </div>

            <div className="mt-8 flex flex-col items-start gap-3">
              <GoogleSignInButton
                onClick={onSignIn}
                disabled={isSigningIn}
                label={isSigningIn ? 'Signing in...' : 'Sign in with Google'}
              />
              {notice && (
                <p className="text-sm text-[#912018]" role="alert">
                  {notice}
                </p>
              )}
              <p className="text-xs text-[#6e6767]">
                Sign in to create forms, manage shareable links, and view locked submissions.
                External reviewers open shared links without needing an account.
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 flex flex-col">
            <div className="flex-1 bg-white border border-[#e7e0df] rounded-lg overflow-hidden flex flex-col">
              <div className="aspect-[4/3] lg:flex-1 bg-[#efa4a9] flex items-center justify-center p-10 overflow-hidden">
                <img
                  src="/assets/aistudio/Soie_Logo_b0c116bc.png"
                  alt="SOIE SWA"
                  referrerPolicy="no-referrer"
                  className="max-h-28 sm:max-h-36 w-auto object-contain select-none"
                  draggable={false}
                />
              </div>
              <div className="px-6 py-5 border-t border-[#e7e0df] bg-white">
                <p className="text-sm font-semibold text-[#363333]">
                  Signed-in studio workspace
                </p>
                <p className="mt-1 text-xs text-[#6e6767] leading-relaxed">
                  Every shared form locks automatically after customer sign-off so approved
                  specifications remain unchanged for manufacturing.
                </p>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
