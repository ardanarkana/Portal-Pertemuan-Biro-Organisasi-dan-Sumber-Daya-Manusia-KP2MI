interface SummaryContentProps {
  text: string;
}

function renderInlineBold(line: string) {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

export function SummaryContent({ text }: SummaryContentProps) {
  const lines = text.split(/\r?\n/);

  return (
    <div className="space-y-2 text-sm text-slate-700 leading-relaxed">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) {
          return <div key={idx} className="h-1" />;
        }
        if (line.startsWith('### ')) {
          return (
            <h4 key={idx} className="text-sm font-bold text-[#0B2545] pt-2">
              {renderInlineBold(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith('## ') || line.startsWith('# ')) {
          const title = line.replace(/^#{1,3}\s+/, '');
          return (
            <h3 key={idx} className="text-base font-bold text-[#0B2545] pt-3 border-b border-slate-100 pb-1">
              {renderInlineBold(title)}
            </h3>
          );
        }
        if (/^[-*•]\s+/.test(line)) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-2">
              <span className="text-[#9A6E12] font-bold mt-0.5" aria-hidden="true">
                •
              </span>
              <p className="flex-1">{renderInlineBold(line.replace(/^[-*•]\s+/, ''))}</p>
            </div>
          );
        }
        if (/^\d+\.\s+/.test(line)) {
          const match = line.match(/^(\d+\.)\s+(.*)$/);
          if (match) {
            return (
              <div key={idx} className="flex items-start gap-2 pl-2">
                <span className="font-mono text-xs font-semibold text-[#0B2545] mt-1 shrink-0">
                  {match[1]}
                </span>
                <p className="flex-1">{renderInlineBold(match[2])}</p>
              </div>
            );
          }
        }
        return <p key={idx}>{renderInlineBold(line)}</p>;
      })}
    </div>
  );
}
