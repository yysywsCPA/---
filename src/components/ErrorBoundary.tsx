import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  error: Error | null;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('应用渲染出错：', error, info);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="recovery-screen">
          <div className="glass-card recovery-card">
            <h1 className="page-title">页面出现错误</h1>
            <p className="page-desc">应用遇到了意外错误，数据已保存在本机。可以刷新页面重试。</p>
            <pre className="error-pre">{this.state.error.message}</pre>
            <div className="row">
              <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
                刷新页面
              </button>
            </div>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
