import { prepareTestDatabase } from '../src/testing.js';

export async function setup(): Promise<void> {
  await prepareTestDatabase('db');
}
