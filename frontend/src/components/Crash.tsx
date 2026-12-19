import { RotateCw } from "lucide-react";
import { Component, type ReactNode } from "react";

/** The last line of defence: a message and a Reload button instead of a blank page. */
export class Crash extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="grid min-h-svh place-items-center bg-night p-6 text-ink">
        <div role="alert" className="glass max-w-md rounded-2xl p-8 text-center">
          <h1 className="text-2xl">This page did not load</h1>
          <p className="mt-3 text-soft">Part of the website could not be downloaded, usually because the connection dropped for a moment. Check your connection, then reload.</p>
          <button type="button" onClick={() => window.location.reload()}
            className="glass-tint mt-6 inline-flex min-h-11 items-center gap-2 rounded-full px-5 font-medium hover:brightness-110">
            <RotateCw size={18} aria-hidden /> Reload
          </button>
        </div>
      </main>
    );
  }
}
