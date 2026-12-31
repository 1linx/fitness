import { localDate } from '../../dates.ts';
import { mergePatch } from '../../plan.ts';
import type { Plan, Proposal } from '../../types.ts';
import { db, now } from '../db.ts';
import { explain, planSchema } from '../schemas.ts';
import { UserError } from '../errors.ts';

export function activePlan(on: string = localDate()): Plan {
	const row =
		db()
			.prepare('SELECT json FROM plan_versions WHERE deleted_at IS NULL AND active_from <= ? ORDER BY active_from DESC, rowid DESC')
			.get(on) ??
		// Before the first plan starts, show the one that is coming.
		db().prepare('SELECT json FROM plan_versions WHERE deleted_at IS NULL ORDER BY active_from, rowid DESC').get();
	return JSON.parse((row as { json: string }).json);
}

function applied(change: unknown): Plan {
	if (!change || typeof change !== 'object' || Array.isArray(change) || !Object.keys(change).length)
		throw new UserError('change_json must be a JSON object holding only the keys to change');
	const r = planSchema.safeParse(mergePatch(activePlan(), change));
	if (!r.success) throw new UserError(`That change would leave an invalid plan. ${explain(r.error)}`);
	return r.data as Plan;
}

export function propose(id: string, change: unknown, reason: string) {
	applied(change);
	const at = now();
	db()
		.prepare('INSERT INTO plan_proposals (id, change_json, reason, created_at, updated_at) VALUES (?, ?, ?, ?, ?)')
		.run(id, JSON.stringify(change), reason, at, at);
}

export function listProposals(): Proposal[] {
	const rows = db()
		.prepare('SELECT * FROM plan_proposals WHERE deleted_at IS NULL ORDER BY created_at DESC LIMIT 20')
		.all() as (Omit<Proposal, 'change'> & { change_json: string })[];
	return rows.map(({ id, change_json, reason, status, decided_at, created_at }) => ({
		id,
		change: JSON.parse(change_json),
		reason,
		status,
		decided_at,
		created_at
	}));
}

/** Only ever called from Al's own login, never from a connector tool. */
export function decide(id: string, accept: boolean) {
	const row = db().prepare("SELECT change_json, reason FROM plan_proposals WHERE id = ? AND status = 'pending'").get(id) as
		| { change_json: string; reason: string }
		| undefined;
	if (!row) return;
	const at = now();
	if (accept) {
		const plan = applied(JSON.parse(row.change_json));
		// A plan accepted before the start date must outrank the seed, which starts then.
		const first = (db().prepare('SELECT MIN(active_from) d FROM plan_versions').get() as { d: string }).d;
		const from = localDate() < first ? first : localDate();
		db()
			.prepare(
				`INSERT INTO plan_versions (id, json, active_from, source, note, created_at, updated_at)
				 VALUES (?, ?, ?, 'coach', ?, ?, ?)`
			)
			.run(crypto.randomUUID(), JSON.stringify(plan), from, row.reason, at, at);
	}
	db()
		.prepare('UPDATE plan_proposals SET status = ?, decided_at = ?, updated_at = ? WHERE id = ?')
		.run(accept ? 'accepted' : 'declined', at, at, id);
}
