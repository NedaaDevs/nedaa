import { Component, type ErrorInfo, type ReactNode } from "react";

import { AppLogger } from "@/utils/appLogger";

const log = AppLogger.create("EngineReader");

type EngineBoundaryProps = {
  // The Classic reader, shown if the new one fails to draw.
  fallback: ReactNode;
  children: ReactNode;
};

// The new reader's pages; an error while drawing them shows the Classic
// reader for the rest of the visit.
class EngineBoundary extends Component<EngineBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError = () => ({ failed: true });

  componentDidCatch(error: Error, info: ErrorInfo) {
    log.e("Render", `New reader failed: ${info.componentStack ?? ""}`, error);
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export default EngineBoundary;
