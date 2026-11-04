import type { DocKind } from '../../lib/types';

export default function ViewerSkeleton({ kind }: { kind: DocKind }) {
  const lines = kind === 'spreadsheet' ? 9 : kind === 'pdf' ? 5 : 12;

  return (
    <div className="viewer-skeleton" aria-hidden="true">
      {kind === 'pdf' ? (
        <div className="skeleton-page">
          <div className="skeleton-block" />
          <div className="skeleton-line skeleton-line-wide" />
          <div className="skeleton-line" />
          <div className="skeleton-line skeleton-line-short" />
        </div>
      ) : (
        <div className="skeleton-doc">
          <div className="skeleton-title" />
          {Array.from({ length: lines }, (_, index) => (
            <div
              key={index}
              className={`skeleton-line ${index % 4 === 3 ? 'skeleton-line-short' : ''}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
