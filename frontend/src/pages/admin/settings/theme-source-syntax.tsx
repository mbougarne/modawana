import type { ReactNode } from 'react';

const json =
  /(?<property>"(?:\\.|[^"\\])*"(?=\s*:))|(?<string>"(?:\\.|[^"\\])*")|(?<literal>\b(?:true|false|null)\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|(?<punctuation>[{}[\],:])/g;
const css =
  /(?<comment>\/\*[\s\S]*?\*\/)|(?<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?<keyword>@[\w-]+)|(?<property>[\w-]+(?=\s*:\s*[^;{}]*(?:;|\})))|(?<literal>#[0-9a-fA-F]{3,8}\b|\b\d+(?:\.\d+)?(?:%|[a-z]+\b)?)|(?<selector>\.[\w-]+)|(?<punctuation>[{}:;(),])/g;
const template =
  /(?<comment><!--[\s\S]*?-->|\{\{-?\s*\/\*[\s\S]*?\*\/\s*-?\}\})|(?<keyword>\{\{[\s\S]*?\}\})|(?<selector><\/?[a-zA-Z][\w:-]*|<!doctype)|(?<property>[\w:-]+(?==))|(?<string>"[^"\n]*"|'[^'\n]*')|(?<punctuation>\/?>)/gi;

export function highlightThemeSource(path: string, source: string): ReactNode {
  const language = path.split('.').at(-1);
  const pattern = language === 'json' ? json : language === 'css' ? css : template;
  const parts: ReactNode[] = [];
  let offset = 0;
  for (const match of source.matchAll(pattern)) {
    const start = match.index;
    const kind = Object.entries(match.groups ?? {}).find((entry) => entry[1] !== undefined)?.[0];
    parts.push(source.slice(offset, start));
    parts.push(
      <span key={start} className={'theme-source-token-' + kind}>
        {match[0]}
      </span>,
    );
    offset = start + match[0].length;
  }
  parts.push(source.slice(offset));
  return parts;
}
