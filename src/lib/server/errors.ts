/** A problem worth explaining to the person or to Claude. Anything else is a bug. */
export class UserError extends Error {
	status: number;
	constructor(message: string, status = 422) {
		super(message);
		this.status = status;
	}
}
