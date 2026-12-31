import { rmSync } from 'node:fs';
export default () => rmSync(`data/e2e-${process.env.E2E_PORT || 4199}`, { recursive: true, force: true });
