-- VIEW tổng hợp thẻ thành viên (màn hình SCR-TV-03, FR-TV-02)
-- Phiếu KHA_DUNG đã quá expiresAt được tính là hết hạn dù trạng thái chưa kịp cập nhật (BR-KM-08).
CREATE VIEW v_the_thanh_vien AS
SELECT m.memberId,
       m.phoneNumber,
       c.cardId,
       c.accumulatedCups                                   AS so_ly_hien_tai,
       8 - c.accumulatedCups                               AS so_ly_con_thieu,
       (SELECT COALESCE(SUM(e.earnedCups), 0) FROM LoyaltyEntry e
         WHERE e.cardId = c.cardId)                        AS tong_ly_da_tich,
       (SELECT COUNT(*) FROM Voucher v WHERE v.cardId = c.cardId
         AND v.status = 'KHA_DUNG'
         AND v.expiresAt >= datetime('now'))               AS phieu_co_the_dung,
       (SELECT COUNT(*) FROM Voucher v WHERE v.cardId = c.cardId
         AND v.status = 'DANG_GIU')                        AS phieu_dang_giu,
       (SELECT COUNT(*) FROM Voucher v WHERE v.cardId = c.cardId
         AND v.status = 'DA_SU_DUNG')                      AS phieu_da_dung,
       (SELECT COUNT(*) FROM Voucher v WHERE v.cardId = c.cardId
         AND (v.status = 'HET_HAN'
              OR (v.status = 'KHA_DUNG' AND v.expiresAt < datetime('now')))) AS phieu_het_han,
       (SELECT COUNT(*) FROM Voucher v WHERE v.cardId = c.cardId) AS tong_phieu
FROM Member m
JOIN LoyaltyCard c ON c.memberId = m.memberId;
