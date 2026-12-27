/** The WebSocket of the browser for client.ts. The only file of net/ that needs a DOM. */
import type { Connect } from './client';

/** The server is where the page is from: the Content-Security-Policy allows nothing else */
export const ownAddress = ({ protocol, host }: { protocol: string; host: string }): string => `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`;

export function webSocketConnect(url: string): Connect {
  return (h) => {
    const ws = new WebSocket(url);
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => h.open();
    ws.onmessage = (e) => h.message(e.data as string | ArrayBuffer);
    ws.onclose = () => h.close();
    return { send: (d) => { if (ws.readyState === WebSocket.OPEN) ws.send(d); }, close: () => ws.close() };
  };
}
