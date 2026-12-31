import { getState } from '#lib/server/services/read.ts';

export const GET = () => Response.json(getState());
