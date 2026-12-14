import { Fragment, type ReactNode } from "react";

// Finds web addresses: anything starting with http:// or https://, or a bare "www." address.
const URL_PATTERN = /\b(?:https?:\/\/|www\.)[^\s<>"]+/gi;

// Punctuation that usually ends a sentence rather than belonging to the address,
// e.g. "see https://example.com." or "(https://example.com)".
const TRAILING = /[.,;:!?'"*\]]+$/;

function splitTrailing(raw: string): [string, string] {
  let url = raw;
  let rest = "";
  for (;;) {
    const m = url.match(TRAILING);
    if (m) {
      rest = m[0] + rest;
      url = url.slice(0, -m[0].length);
      continue;
    }
    // Drop a closing bracket only if the address has no matching opening one,
    // so Wikipedia-style links like https://en.wikipedia.org/wiki/Foo_(bar) stay whole.
    if (url.endsWith(")") && (url.match(/\(/g)?.length ?? 0) < (url.match(/\)/g)?.length ?? 0)) {
      rest = ")" + rest;
      url = url.slice(0, -1);
      continue;
    }
    return [url, rest];
  }
}

/**
 * Shows plain text with every web address turned into a link that opens in a new tab.
 * The text is never treated as HTML, and only http/https links are made, so a message
 * can't sneak in a harmful "javascript:" link.
 */
export function LinkifiedText({ text, className }: { text: string; className?: string }) {
  const parts: ReactNode[] = [];
  let last = 0;

  for (const match of text.matchAll(URL_PATTERN)) {
    const start = match.index ?? 0;
    const [label, rest] = splitTrailing(match[0]);
    if (!label || label.toLowerCase() === "www." || /^https?:\/\/$/i.test(label)) continue;

    const href = /^https?:\/\//i.test(label) ? label : `https://${label}`;
    if (start > last) parts.push(<Fragment key={`t${last}`}>{text.slice(last, start)}</Fragment>);
    parts.push(
      <a
        key={`a${start}`}
        href={href}
        target="_blank"
        rel="noopener noreferrer nofollow"
        className="font-semibold text-chat underline underline-offset-2 hover:opacity-80"
      >
        {label}
      </a>,
    );
    last = start + label.length;
    if (rest) {
      parts.push(<Fragment key={`r${last}`}>{rest}</Fragment>);
      last += rest.length;
    }
  }
  if (last < text.length) parts.push(<Fragment key={`t${last}`}>{text.slice(last)}</Fragment>);

  return <p className={className}>{parts}</p>;
}
