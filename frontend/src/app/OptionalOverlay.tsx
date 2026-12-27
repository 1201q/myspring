import { Component, lazy, Suspense } from "react";
import type { ComponentType, ReactNode } from "react";
import { createPortal } from "react-dom";
import Toast from "../ui/Toast";

type Props<P> = {
  label: string;
  load: () => Promise<{ default: ComponentType<P> }>;
  /** Shared toast slot, so a failure never sits under the playback bar. */
  errorHost: HTMLElement | null;
  children: (Overlay: ComponentType<P>) => ReactNode;
};
type State<P> = { Overlay: ComponentType<P>; failed: boolean; retried: boolean };

/** A map layer whose code loads when it is first turned on. Its failure leaves the map usable. */
export default class OptionalOverlay<P extends object> extends Component<Props<P>, State<P>> {
  // React.lazy keeps a rejection forever, so each mount and each retry gets its own.
  state: State<P> = { Overlay: this.create(), failed: false, retried: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  create() {
    return lazy(this.props.load) as unknown as ComponentType<P>;
  }

  retry = () => this.setState({ Overlay: this.create(), failed: false, retried: true });

  render() {
    const { label, errorHost, children } = this.props;
    const { Overlay, failed, retried } = this.state;
    if (!failed) return <Suspense fallback={null}>{children(Overlay)}</Suspense>;
    if (!errorHost) return null;
    // A chunk removed by a new deployment never comes back; only a reload finds the new one.
    return createPortal(
      <Toast
        retryLabel={retried ? "새로고침" : undefined}
        onRetry={retried ? () => window.location.reload() : this.retry}
      >
        {label} 레이어를 불러오지 못했습니다.
      </Toast>,
      errorHost,
    );
  }
}
