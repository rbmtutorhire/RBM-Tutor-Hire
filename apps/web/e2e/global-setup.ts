import { execSync } from 'node:child_process';

export default async function globalSetup(): Promise<void> {
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/seed-e2e-school.ts', {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/seed-e2e-whatsapp.ts', {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/seed-e2e-teacher.ts', {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
  execSync('pnpm --filter @rbm/api exec tsx src/scripts/seed-e2e-requests.ts', {
    cwd: process.cwd(),
    stdio: 'inherit',
  });
}
