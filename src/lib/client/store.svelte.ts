import { localDate } from '../dates.ts';
import type { State } from '../types.ts';
import { discard, enqueue, entries, flush, getKv, overlay, retry, wipe, type Entry, type NewOp, type SyncResult } from './sync.ts';

class Store {
	base = $state.raw<State | null>(null);
	queue = $state.raw<Entry[]>([]);
	status = $state<SyncResult | 'starting'>('starting');
	syncing = $state(false);
	loaded = $state(false);
	today = $state(localDate());
	toast = $state('');
	/** Server data with everything still queued laid on top. */
	view = $derived(this.base && overlay(this.base, this.queue));

	#channel?: BroadcastChannel;
	#toastTimer?: ReturnType<typeof setTimeout>;

	async start() {
		await this.#reload();
		this.loaded = true;
		this.#channel = new BroadcastChannel('fitness-sync');
		this.#channel.onmessage = () => this.#reload();
		addEventListener('online', () => this.sync());
		document.addEventListener('visibilitychange', () => {
			if (document.visibilityState !== 'visible') return;
			this.today = localDate();
			this.sync();
		});
		setInterval(() => {
			this.today = localDate();
			if (this.queue.some((e) => !e.error)) this.sync();
		}, 30_000);
		await this.sync();
	}

	#reload = async () => {
		const [base, queue] = await Promise.all([getKv<State>('base'), entries()]);
		this.base = base ?? null;
		this.queue = queue;
	};

	async sync() {
		this.syncing = true;
		try {
			this.status = await flush(() => {
				this.#reload();
				this.#channel?.postMessage('changed');
			});
		} finally {
			await this.#reload();
			this.syncing = false;
		}
	}

	/** Saves on the phone first. Sending happens afterwards and is never waited for. */
	async save(op: NewOp, message = 'Saved', photos: { id: string; data: ArrayBuffer }[] = []) {
		await enqueue($state.snapshot(op) as NewOp, photos);
		await this.#reload();
		if (message) this.say(message);
		void this.sync();
		// A bonus only: also covers the app being closed before it sends.
		const reg = await navigator.serviceWorker?.getRegistration();
		(reg as unknown as { sync?: { register(t: string): Promise<void> } })?.sync?.register('outbox').catch(() => {});
	}

	say(text: string) {
		this.toast = text;
		clearTimeout(this.#toastTimer);
		this.#toastTimer = setTimeout(() => (this.toast = ''), 2500);
	}

	async retry(key: string) {
		await retry(key);
		await this.sync();
	}
	async discard(key: string) {
		await discard(key);
		await this.#reload();
	}
	async signOut() {
		await fetch('/api/logout', { method: 'POST' });
		await wipe();
		location.href = '/login';
	}
}

export const store = new Store();
