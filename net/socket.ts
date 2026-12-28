/** The browser connection via couchgames-sdk/net (WebSocket + WebRTC direct/hybrid). The only file of net/ that needs a DOM. */
import { open, type IceServer } from 'couchgames-sdk/net';
import type { Connect } from './client';
import { rules } from './room';

/** The server is where the page is from: the Content-Security-Policy allows nothing else */
export const ownAddress = ({ protocol, host }: { protocol: string; host: string }): string => `${protocol === 'https:' ? 'wss' : 'ws'}://${host}/ws`;

export function webSocketConnect(url: string, iceServers?: readonly IceServer[]): Connect {
  return (into, hello, events, { build, direct, score }) =>
    open({ url, build, rules: rules(), into, hello, direct, score, ...(iceServers?.length ? { iceServers } : {}) }, events);
}
