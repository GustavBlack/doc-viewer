import { Component, lazy, Suspense, type ReactNode } from 'react';

import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const MarkdownView = lazy(() => import('./MarkdownView'));
const DocxView = lazy(() => import('./DocxView'));
const PdfView = lazy(() => import('./PdfView'));
const SpreadsheetView = lazy(() => import('./SpreadsheetView'));
const XmlView = lazy(() => import('./XmlView'));
const HtmlView = lazy(() => import('./HtmlView'));
const TextView = lazy(() => import('./TextView'));

interface ViewerBoundaryProps {
  children: ReactNode;
  onError: (message: string) => void;
}

interface ViewerBoundaryState {
  failed: boolean;
}

class ViewerBoundary extends Component<ViewerBoundaryProps, ViewerBoundaryState> {
  state: ViewerBoundaryState = { failed: false };

  static getDerivedStateFromError(): ViewerBoundaryState {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    this.props.onError(error.message || 'The document could not be rendered.');
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

export default function ViewerHost(props: ViewerProps) {
  const { pane } = props;

  const viewer = (() => {
    switch (pane.file.kind) {
      case 'markdown':
        return <MarkdownView {...props} />;
      case 'docx':
        return <DocxView {...props} />;
      case 'pdf':
        return <PdfView {...props} />;
      case 'spreadsheet':
        return <SpreadsheetView {...props} />;
      case 'xml':
        return <XmlView {...props} />;
      case 'html':
        return <HtmlView {...props} />;
      case 'text':
      case 'code':
        return <TextView {...props} />;
      default:
        return (
          <div className="viewer-empty">
            This file type is not supported yet. Doc Viewer opens Markdown, Word,
            Excel, CSV, PDF, XML, HTML, text, and code files.
          </div>
        );
    }
  })();

  return (
    <ViewerBoundary key={`${pane.file.key}-${pane.reloadNonce}`} onError={props.onError}>
      <Suspense fallback={<ViewerSkeleton kind={pane.file.kind} />}>{viewer}</Suspense>
    </ViewerBoundary>
  );
}
