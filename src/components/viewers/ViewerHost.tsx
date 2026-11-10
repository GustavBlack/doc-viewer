import { Component, lazy, Suspense, type ReactNode } from 'react';

import { activeViewMode } from '../../lib/viewModes';
import ViewerSkeleton from './ViewerSkeleton';
import type { ViewerProps } from './viewerTypes';

const MarkdownView = lazy(() => import('./MarkdownView'));
const DocxView = lazy(() => import('./DocxView'));
const DocxLayoutView = lazy(() => import('./DocxLayoutView'));
const PdfView = lazy(() => import('./PdfView'));
const SpreadsheetView = lazy(() => import('./SpreadsheetView'));
const XmlView = lazy(() => import('./XmlView'));
const HtmlView = lazy(() => import('./HtmlView'));
const HtmlFrameView = lazy(() => import('./HtmlFrameView'));
const TextView = lazy(() => import('./TextView'));
const JsonView = lazy(() => import('./JsonView'));
const ImageView = lazy(() => import('./ImageView'));
const NotebookView = lazy(() => import('./FormatViews').then((module) => ({ default: module.NotebookView })));
const EpubView = lazy(() => import('./FormatViews').then((module) => ({ default: module.EpubView })));
const OdtView = lazy(() => import('./FormatViews').then((module) => ({ default: module.OdtView })));
const PptxView = lazy(() => import('./FormatViews').then((module) => ({ default: module.PptxView })));
const RtfView = lazy(() => import('./FormatViews').then((module) => ({ default: module.RtfView })));

interface ViewerBoundaryProps {
  children: ReactNode;
  onError: (message: string) => void;
}

class ViewerBoundary extends Component<ViewerBoundaryProps, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  componentDidCatch(error: Error): void {
    this.props.onError(error.message || 'The document could not be rendered.');
  }

  render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}

const SOURCE_LANGUAGE: Record<string, string> = {
  markdown: 'markdown',
  html: 'xml',
  xml: 'xml',
  notebook: 'json',
};

function pick(props: ViewerProps): ReactNode {
  const { pane, viewMode } = props;
  const { kind } = pane.file;

  if (viewMode === 'source' || viewMode === 'text') {
    // Code files pick their grammar inside TextView, which keeps highlight.js out of the main chunk.
    const language = viewMode === 'text' ? null : kind === 'code' ? undefined : (SOURCE_LANGUAGE[kind] ?? null);
    return <TextView {...props} language={language} />;
  }

  switch (kind) {
    case 'markdown':
      return <MarkdownView {...props} />;
    case 'docx':
      return viewMode === 'layout' ? <DocxLayoutView {...props} /> : <DocxView {...props} />;
    case 'pdf':
      return <PdfView {...props} />;
    case 'spreadsheet':
      return <SpreadsheetView {...props} />;
    case 'xml':
      return viewMode === 'image' ? <ImageView {...props} /> : <XmlView {...props} />;
    case 'html':
      return viewMode === 'original' ? <HtmlFrameView {...props} /> : <HtmlView {...props} />;
    case 'code':
      return viewMode === 'tree' ? <JsonView {...props} /> : <TextView {...props} />;
    case 'text':
      return <TextView {...props} />;
    case 'image':
      return <ImageView {...props} />;
    case 'notebook':
      return <NotebookView {...props} />;
    case 'epub':
      return <EpubView {...props} />;
    case 'odt':
      return <OdtView {...props} />;
    case 'pptx':
      return <PptxView {...props} />;
    case 'rtf':
      return <RtfView {...props} />;
    default:
      return <div className="viewer-empty">This file type is not supported yet.</div>;
  }
}

export default function ViewerHost(props: Omit<ViewerProps, 'viewMode'>) {
  const { pane } = props;
  const viewMode = activeViewMode(pane.file, pane.viewMode);
  const full: ViewerProps = { ...props, viewMode };
  return (
    <ViewerBoundary key={`${pane.file.key}-${pane.reloadNonce}-${viewMode}`} onError={props.onError}>
      <Suspense fallback={<ViewerSkeleton kind={pane.file.kind} />}>{pick(full)}</Suspense>
    </ViewerBoundary>
  );
}
