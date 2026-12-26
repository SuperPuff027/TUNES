import type { Tab } from '../music/tab';
import { request } from './db';

export const listTabs = async (): Promise<Tab[]> =>
  ((await request<Tab[]>('tabs', 'readonly', (t) => t.getAll())) ?? []).sort((a, b) => b.createdAt - a.createdAt);
export const saveTab = async (tab: Tab): Promise<void> => { await request('tabs', 'readwrite', (t) => t.put(tab)); };
export const deleteTab = async (id: string): Promise<void> => { await request('tabs', 'readwrite', (t) => t.delete(id)); };
