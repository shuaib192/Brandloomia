-- BILL-4: human invoice numbers (BL-2026-000123) are assigned when an invoice is paid, from one
-- platform-wide sequence so they never repeat. Gaps are possible (a rolled-back payment) and fine.
-- The app and admin roles get USAGE through the default privileges set in the init migration.
CREATE SEQUENCE "subscription_invoice_number_seq" START 1;
