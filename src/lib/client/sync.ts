import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { addPhoto, applyOp } from '../apply.ts';
import type { Op, State } from '../types.ts';

// The offline queue. Used by both the page and the service worker, so no DOM in here.

export type Entry = {
	/** Writes to the same thing share a key, so five edits offline send once. */
	key: string;
	seq: number;
	added: number;
	tries: number;
	/** Set when the server refused it. Shown to Al, who can retry or discard. */
	error?: string;
} & ({ type: 'op'; op: Op } | { type: 'photo'; photo_id: string; meal_id: string });

interface Schema extends DBSchema {
	kv: { key: string; value: unknown };
	outbox: { key: string; value: Entry; indexes: { seq: number } };
	photos: { key: string; value: ArrayBuffer };
}

let opened: Promise<IDBPDatabase<Schema>> | undefined;
const idb = () =>
	(opened ??= openDB<Schema>('fitness', 1, {
		upgrade(d) {
			d.createObjectStore('kv');
			d.createObjectStore('outbox', { keyPath: 'key' }).createIndex('seq', 'seq');
			d.createObjectStore('photos');
		}
	}));

export const getKv = async <T>(key: string) => (await (await idb()).get('kv', key)) as T | undefined;
export const setKv = async (key: string, value: unknown) => void (await (await idb()).put('kv', value, key));
export const delKv = async (key: string) => (await idb()).delete('kv', key);
export const entries = async () => (await idb()).getAllFromIndex('outbox', 'seq');
export const localPhoto = async (id: string) => (await idb()).get('photos', id);

export async function wipe() {
	const d = await idb();
	await Promise.all([d.clear('kv'), d.clear('outbox'), d.clear('photos')]);
}

function keyFor(op: Op): string {
	switch (op.kind) {
		case 'session.save':
		case 'meal.save':
		case 'drink.save':
		case 'measurement.save':
			return `${op.kind}:${op.data.id}`;
		case 'daily.save':
			return `daily:${op.data.local_date}`;
		case 'settings.save':
			return 'settings';
		default:
			return op.id;
	}
}

type NewOp = Op extends infer O ? (O extends Op ? Omit<O, 'id'> : never) : never;
export type { NewOp };

/** Stores a write, and any photos with it, in one transaction. */
export async function enqueue(newOp: NewOp, photos: { id: string; data: ArrayBuffer }[] = []) {
	const op = { ...newOp, id: crypto.randomUUID() } as Op;
	const tx = (await idb()).transaction(['outbox', 'photos'], 'readwrite');
	const box = tx.objectStore('outbox');
	const last = await box.index('seq').openCursor(null, 'prev');
	let seq = (last?.value.seq ?? 0) + 1;
	const key = keyFor(op);
	const old = await box.get(key);
	if (old?.type === 'op' && (op.kind === 'daily.save' || op.kind === 'settings.save'))
		op.data = { ...old.op.data, ...op.data } as never;
	await box.put({ key, seq: old?.seq ?? seq, added: old?.added ?? Date.now(), tries: 0, type: 'op', op });
	for (const p of photos) {
		await tx.objectStore('photos').put(p.data, p.id);
		await box.put({ key: `photo:${p.id}`, seq: ++seq, added: Date.now(), tries: 0, type: 'photo', photo_id: p.id, meal_id: (op.data as { id: string }).id });
	}
	await tx.done;
}

export async function retry(key: string) {
	const d = await idb();
	const e = await d.get('outbox', key);
	if (e) await d.put('outbox', { ...e, tries: 0, error: undefined });
}

export async function discard(key: string) {
	const d = await idb();
	const e = await d.get('outbox', key);
	if (e?.type === 'photo') await d.delete('photos', e.photo_id);
	await d.delete('outbox', key);
}

export const overlay = (base: State, list: Entry[]): State =>
	list.reduce((s, e) => (e.type === 'op' ? applyOp(s, e.op) : addPhoto(s, e.meal_id, e.photo_id)), base);

async function send(e: Entry): Promise<Response> {
	// Without a limit, a dead connection could hold the queue for minutes.
	const signal = AbortSignal.timeout(e.type === 'photo' ? 60_000 : 20_000);
	if (e.type === 'op')
		return fetch('/api/sync', {
			method: 'POST',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(e.op),
			signal
		});
	const body = await localPhoto(e.photo_id);
	if (!body) return new Response(null, { status: 200 });
	return fetch(`/api/photos/${e.photo_id}?meal=${e.meal_id}`, {
		method: 'PUT',
		headers: { 'content-type': 'image/jpeg' },
		body,
		signal
	});
}

export type SyncResult = 'ok' | 'offline' | 'signed_out';
const MAX_TRIES = 5;

async function run(changed: () => void): Promise<SyncResult> {
	const d = await idb();
	for (;;) {
		const e = (await entries()).find((x) => !x.error);
		if (!e) break;
		let res: Response;
		try {
			res = await send(e);
		} catch {
			return 'offline';
		}
		if (res.status === 401) return 'signed_out';

		const tx = d.transaction(['outbox', 'photos', 'kv'], 'readwrite');
		const box = tx.objectStore('outbox');
		const current = await box.get(e.key);
		// It may have been edited while this copy was in flight. If so the newer one still has to go.
		const same = current && (current.type === 'photo' || (e.type === 'op' && current.op.id === e.op.id));
		if (res.ok) {
			if (same) await box.delete(e.key);
			if (e.type === 'photo') await tx.objectStore('photos').delete(e.photo_id);
			const base = (await tx.objectStore('kv').get('base')) as State | undefined;
			if (base) await tx.objectStore('kv').put(overlay(base, [e]), 'base');
		} else if (same) {
			const temporary = res.status === 429 || res.status >= 500;
			const tries = current.tries + 1;
			await box.put({
				...current,
				tries,
				error: temporary && tries < MAX_TRIES ? undefined : `The server refused this (${res.status})`
			});
			await tx.done;
			changed();
			if (temporary) return 'offline';
			continue;
		}
		await tx.done;
		changed();
	}
	try {
		const res = await fetch('/api/state', { signal: AbortSignal.timeout(20_000) });
		if (res.status === 401) return 'signed_out';
		if (!res.ok) return 'offline';
		await setKv('base', await res.json());
		changed();
		return 'ok';
	} catch {
		return 'offline';
	}
}

/** Sends everything waiting, in order, then fetches fresh data. One runner at a time across tabs and the worker. */
export const flush = (changed: () => void = () => {}): Promise<SyncResult> =>
	navigator.locks.request('fitness-sync', () => run(changed));
