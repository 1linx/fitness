module.exports = {
	apps: [
		{
			name: 'fitness',
			cwd: __dirname,
			script: 'build/index.js',
			// .env sits next to this file on the server. The heap cap keeps the process small.
			node_args: '--env-file=.env --max-old-space-size=96',
			// SQLite wants one writer, and the estimate queue lives in memory. Never cluster this.
			exec_mode: 'fork',
			instances: 1,
			max_memory_restart: '250M',
			env: { NODE_ENV: 'production', MALLOC_ARENA_MAX: '2' }
		}
	]
};
