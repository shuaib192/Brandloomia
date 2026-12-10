import { useTestDatabase } from '@brandloomia/db/testing';

// Tests use their own database (<db>_test_worker), never dev data.
useTestDatabase('worker');
