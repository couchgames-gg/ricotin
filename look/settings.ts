/** The places of the look lab, see kit.ts */
import { kitSetting } from './setting-kit';
import { tableSetting } from './setting-table';
import type { LookId, Setting } from './kit';

export const settings: Record<Exclude<LookId, 'diorama'>, () => Setting> = { table: tableSetting, kit: kitSetting };
