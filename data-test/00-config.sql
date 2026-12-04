-- 00-config.sql
-- Hướng dẫn khi sửa hoặc đưa file cho AI
-- Chỉnh duy nhất dòng INSERT INTO demo_bbq_scale để đổi quy mô; các giới hạn ghi bên dưới.
-- Giữ tên cột, ngày Việt Nam và khóa lịch sử ổn định. Tăng đơn thì kiểm tra lại tồn và kết quả báo cáo.
-- Giữ cấu trúc bảng tạm và khóa tham chiếu. BEGIN/COMMIT ở file đầu mối.


-- Khoảng hỗ trợ: 6–90 nhân viên, 1–300 khách, 12–500 đơn lịch sử,
-- 3–250 đơn khách mới. 30 đơn thanh toán của ca vận hành gốc luôn được giữ.
CREATE TEMP TABLE demo_bbq_scale (
 extra_employees integer CHECK (extra_employees BETWEEN 6 AND 90),
 members integer CHECK (members BETWEEN 1 AND 300),
 historical_sales integer CHECK (historical_sales BETWEEN 12 AND 500),
 pending_customer_orders integer CHECK (pending_customer_orders BETWEEN 3 AND 250)
) ON COMMIT DROP;
INSERT INTO demo_bbq_scale VALUES (18, 80, 168, 12);

-- Lịch sử theo ca trưa/tối, ưu tiên cuối tuần. Hash cố định để dễ tái hiện.
CREATE TEMP TABLE demo_bbq_history ON COMMIT DROP AS
WITH slots AS (
 SELECT d.day + (ARRAY[TIME '11:45',TIME '12:15',TIME '12:45',TIME '13:15',
                        TIME '17:45',TIME '18:15',TIME '18:45',TIME '19:15',
                        TIME '19:45',TIME '20:15',TIME '20:45',TIME '21:15'])[s.slot]
        + mod(d.day_number*13+s.slot*7,19)*INTERVAL '1 minute' AS local_time,
        md5(d.day_number||':'||s.slot) AS sample_key
 FROM generate_series(2,84) AS d0(day_number)
 CROSS JOIN LATERAL (
  SELECT d0.day_number,(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Ho_Chi_Minh')::date-d0.day_number AS day
 ) d
 CROSS JOIN LATERAL generate_series(1,12) s(slot)
 WHERE extract(isodow FROM d.day)>=5 OR s.slot NOT IN (1,4,6,11,12)
), picked AS (
 SELECT local_time FROM slots ORDER BY sample_key LIMIT (SELECT historical_sales FROM demo_bbq_scale)
)
SELECT row_number() OVER (ORDER BY local_time)::int AS seq,
       local_time AT TIME ZONE 'Asia/Ho_Chi_Minh' AS paid_at
FROM picked;

