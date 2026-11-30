import React from 'react';
import { firebaseConfig, type FirestoreErrorInfo } from '../lib/firebase';
import { Button } from './ui/Primitives';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
  isQuotaError: boolean;
  isDailyFreeQuotaError: boolean;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = {
      hasError: false,
      message: '',
      isQuotaError: false,
      isDailyFreeQuotaError: false,
    };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    let rawMsg = error.message || 'An unexpected error occurred.';
    try {
      const parsed = JSON.parse(rawMsg) as FirestoreErrorInfo;
      if (parsed && typeof parsed.error === 'string') {
        rawMsg = parsed.error;
      }
    } catch {
      // non-JSON error message
    }

    const isDailyFreeQuotaError = rawMsg.includes(
      "Quota exceeded for quota metric 'Free daily read units per project (free tier database)'"
    );
    const isQuotaError =
      isDailyFreeQuotaError || rawMsg.toLowerCase().includes('quota exceeded');

    return {
      hasError: true,
      message: rawMsg,
      isQuotaError,
      isDailyFreeQuotaError,
    };
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const upgradeUrl = `https://console.firebase.google.com/project/${firebaseConfig.projectId}/firestore/databases/${firebaseConfig.firestoreDatabaseId}/data?openUpgradeDialog=true`;

    return (
      <div className="min-h-screen bg-[#F1E9F6] text-[#241E2B] flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-[#FCF9FD] border border-[#241E2B]/20 rounded-2xl p-6 space-y-4 shadow-lg">
          <h2 className="font-heading text-xl text-[#241E2B]">
            {this.state.isQuotaError ? 'Database Quota Reached' : 'Unable to Sync Data'}
          </h2>
          <p className="text-xs text-[#564E63] leading-relaxed">
            {this.state.isQuotaError
              ? 'Your free Firestore daily usage quota has been exceeded. It resets automatically tomorrow.'
              : this.state.message}
          </p>
          {this.state.isDailyFreeQuotaError && (
            <p className="text-xs text-[#564E63]">
              You can manage or upgrade your Firestore plan in the{' '}
              <a
                href={upgradeUrl}
                target="_blank"
                rel="noreferrer"
                className="underline font-semibold text-[#241E2B]"
              >
                Firebase Console
              </a>
              .
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button
              variant="primary"
              size="sm"
              onClick={() => window.location.reload()}
            >
              Reload App
            </Button>
          </div>
        </div>
      </div>
    );
  }
}
