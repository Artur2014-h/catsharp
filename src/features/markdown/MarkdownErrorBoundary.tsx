import { Component, type ErrorInfo, type ReactNode } from "react";

export type MarkdownErrorBoundaryProps = {
  fallback: ReactNode;
  resetKey?: string;
  children: ReactNode;
};

type State = { failed: boolean };

/**
 * Catches parser/render failures for untrusted Markdown so a pathological
 * document (for example thousands of nested structures) shows a localized
 * error instead of unmounting the whole application.
 */
export class MarkdownErrorBoundary extends Component<MarkdownErrorBoundaryProps, State> {
  state: State = { failed: false };

  static getDerivedStateFromError(): State {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error("cat# Markdown rendering failed", error, info.componentStack);
  }

  componentDidUpdate(previous: MarkdownErrorBoundaryProps): void {
    if (this.state.failed && previous.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}
