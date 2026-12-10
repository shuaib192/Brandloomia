import { prepareTestDatabase } from '@brandloomia/db/testing';

export async function setup(): Promise<void> {
  await prepareTestDatabase('worker');
}
