import { Component } from 'react';
import { reloadFresh } from '../lib/lazyRetry';
export default class ErrorBoundary extends Component {
  state = { err: null };
  static getDerivedStateFromError(err) { return { err }; }
  render() {
    if (!this.state.err) return this.props.children;
    return (<div className="card" role="alert" style={{ margin: '40px auto', maxWidth: 640 }}>
      <h2 className="err">حدث خطأ في عرض الصفحة</h2>
      <p className="muted">أرسل لي هذا النص لأصلح السبب:</p>
      <pre dir="ltr" style={{ whiteSpace: 'pre-wrap', fontSize: '.85rem' }}>{String(this.state.err?.stack || this.state.err).slice(0, 900)}</pre>
      <button className="btn" onClick={reloadFresh}>إعادة المحاولة</button></div>);
  }
}
