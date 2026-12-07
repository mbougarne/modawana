import { useLayoutEffect, useMemo, useRef } from 'react';
import type { CSSProperties } from 'react';
import type { BuilderDevice } from '../api/content';
import type { PreviewMessage } from './BuilderCodePanel';

const previewPolicy =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'self' 'nonce-NONCE'; img-src 'self'; font-src 'self'; media-src 'self'; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'";

function scriptFrame(html: string, device: BuilderDevice, source: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const nonce = doc.querySelector<HTMLMetaElement>('meta[name="csp-nonce"]')?.content ?? '';
  if (!/^[a-f0-9]{32}$/i.test(nonce)) {
    return '';
  }
  doc
    .querySelectorAll('script, base, meta[http-equiv], meta[name="csp-nonce"]')
    .forEach((node) => node.remove());
  doc.querySelectorAll('a[href], area[href]').forEach((link) => link.removeAttribute('href'));
  // A parsed document serializes nonce attributes as empty. Restore the
  // editor's nonce on trusted styles and the bootstrap when writing srcdoc.
  doc.querySelectorAll('style').forEach((style) => {
    style.removeAttribute('nonce');
    style.setAttribute('data-preview-nonce', '');
  });
  doc.documentElement.dataset.builderDevice = device;
  const csp = doc.createElement('meta');
  csp.httpEquiv = 'Content-Security-Policy';
  csp.content = previewPolicy.replace('NONCE', nonce);
  const referrer = doc.createElement('meta');
  referrer.name = 'referrer';
  referrer.content = 'no-referrer';
  doc.head.prepend(csp, referrer);
  const script = doc.createElement('script');
  script.setAttribute('data-preview-nonce', '');
  // The bootstrap can only post console output. Insert the source as text in
  // a second script to keep HTML parsing separate from the author's code.
  script.textContent = `
    (() => {
      const nonce = document.currentScript.nonce;
      const send = (type, text) => parent.postMessage({ builderConsole: true, type, text: String(text).slice(0, 400) }, '*');
      addEventListener('error', (event) => send('error', event.message));
      addEventListener('unhandledrejection', (event) => send('error', event.reason));
      for (const type of ['log', 'warn', 'error']) {
        console[type] = (...values) => send(type, values.map(String).join(' '));
      }
      const script = document.createElement('script');
      script.nonce = nonce;
      script.textContent = ${JSON.stringify(source).replaceAll('<', '\\u003c')};
      document.body.append(script);
    })();
  `;
  doc.body.append(script);
  return (
    '<!doctype html>' +
    doc.documentElement.outerHTML.replaceAll(' data-preview-nonce=""', ` nonce="${nonce}"`)
  );
}

export function BuilderScriptPreview({
  html,
  device,
  source,
  title,
  style,
  onMessage,
}: {
  html: string;
  device: BuilderDevice;
  source: string;
  title: string;
  style?: CSSProperties;
  onMessage: (message: PreviewMessage) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const callback = useRef(onMessage);
  callback.current = onMessage;
  const srcDoc = useMemo(() => scriptFrame(html, device, source), [html, device, source]);
  useLayoutEffect(() => {
    function receive(event: MessageEvent) {
      if (event.origin !== 'null' || event.source !== frame.current?.contentWindow) {
        return;
      }
      const { builderConsole, type, text } = event.data ?? {};
      if (
        builderConsole === true &&
        ['log', 'warn', 'error'].includes(type) &&
        typeof text === 'string'
      ) {
        callback.current({ type, text: text.slice(0, 400) });
      }
    }
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, []);
  return (
    <iframe
      ref={frame}
      title={title}
      sandbox="allow-scripts"
      referrerPolicy="no-referrer"
      srcDoc={srcDoc}
      style={style}
    />
  );
}
