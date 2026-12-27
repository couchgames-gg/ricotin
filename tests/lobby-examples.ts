import type { Person } from '../sdk/contract';

export const SECRET = 'Zk3v9QeXw1-t7LrB_uM5aA';
export const person = (id: string, name: string): Person => ({ id, name, color: '#2463d6', figure: 'cat', picture: 'data:image/svg+xml,%3Csvg/%3E', here: true });
