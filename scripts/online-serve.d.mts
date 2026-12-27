import type { ChildProcess } from 'node:child_process';
export const LOBBY: string;
export function startGameServer(file: string, port: number, origins: string[]): Promise<ChildProcess>;
export interface Served { cut(): void; mend(): void; close(): Promise<void> }
export function serveGame(options: { web: string; port: number; hosts: string[]; upstream: number; lobby(hostname: string): string }): Promise<Served>;
