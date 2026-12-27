/** The places of the look lab, see kit.ts */
import { dioramaSetting } from './setting-diorama';
import { kitSetting } from './setting-kit';
import { tableSetting } from './setting-table';
import type { LookId, Setting } from './kit';

export const settings: Record<LookId, () => Setting> = { table: tableSetting, kit: kitSetting, diorama: dioramaSetting };
