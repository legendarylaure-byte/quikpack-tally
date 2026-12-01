import { highlightSegments } from "@/lib/smart-search";

export function HighlightedText({
  value,
  query,
}: {
  value: string;
  query: string;
}) {
  const segments = highlightSegments(value, query);
  if (segments.length === 0) {
    return null;
  }
  return (
    <>
      {segments.map((segment, index) =>
        segment.match ? (
          <mark key={index} className="rounded bg-brand/20 px-0.5 text-navy">
            {segment.text}
          </mark>
        ) : (
          <span key={index}>{segment.text}</span>
        ),
      )}
    </>
  );
}
