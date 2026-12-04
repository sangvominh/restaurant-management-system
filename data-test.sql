-- Bộ dữ liệu demo BBQ. Xem data-test/README.md trước khi tùy biến.
\set ON_ERROR_STOP on
BEGIN;
\ir data-test/00-config.sql
\ir data-test/01-danh-muc.sql
\ir data-test/02-cong-thuc.sql
\ir data-test/03-kich-ban-ban-hang.sql
\ir data-test/04-kho-va-bep.sql
\ir data-test/05-don-hang-va-thanh-toan.sql
\ir data-test/06-luong-va-kiem-tra.sql
COMMIT;
