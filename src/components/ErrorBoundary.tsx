import React from "react";

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: "" };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error.message || "ایپلیکیشن میں غیر متوقع خرابی پیش آ گئی۔",
    };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center p-6 text-right">
          <div className="max-w-lg w-full bg-white border border-stone-200 rounded-2xl p-8 text-center shadow-sm">
            <h1 className="font-urdu-display text-2xl font-bold text-[#0F5132] leading-[2.0]">
              سوال جواب
            </h1>
            <p className="mt-4 text-base text-[#292524] leading-relaxed">
              معذرت، نظام میں ایک تکنیکی رکاوٹ پیش آئی ہے۔ براہِ کرم صفحہ دوبارہ لوڈ کریں۔
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-6 px-6 py-2.5 rounded-lg bg-[#0F5132] hover:bg-[#0B3D25] text-white text-sm font-medium transition-colors cursor-pointer"
            >
              صفحہ دوبارہ لوڈ کریں
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
