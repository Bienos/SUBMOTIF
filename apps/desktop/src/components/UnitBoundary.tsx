// Keeps one failing hardware face from blanking the whole Booth: shows the error in place of the unit.
import { Component, ReactNode } from "react";

export class UnitBoundary extends Component<{ name: string; children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(e: unknown) { return { error: e instanceof Error ? e.message : String(e) }; }
  componentDidUpdate(prev: { name: string }) { if (prev.name !== this.props.name && this.state.error) this.setState({ error: null }); }
  render() {
    if (this.state.error) return <div className="notice warn" role="alert" data-unit-error={this.props.name}>{this.props.name}: this unit failed to load ({this.state.error})</div>;
    return this.props.children;
  }
}
