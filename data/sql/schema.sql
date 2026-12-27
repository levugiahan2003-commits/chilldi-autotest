-- Lược đồ rút gọn theo từ điển dữ liệu (mục 3.x): Member, LoyaltyCard, LoyaltyEntry, Voucher
-- Thời gian lưu theo UTC, định dạng 'YYYY-MM-DD HH:MM:SS'
CREATE TABLE Member (
  memberId    TEXT PRIMARY KEY,
  phoneNumber TEXT NOT NULL UNIQUE CHECK (length(phoneNumber) = 10 AND phoneNumber GLOB '0[0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]'),
  createdAt   TEXT NOT NULL
);
CREATE TABLE LoyaltyCard (
  cardId          TEXT PRIMARY KEY,
  memberId        TEXT NOT NULL UNIQUE REFERENCES Member(memberId),
  accumulatedCups INTEGER NOT NULL CHECK (accumulatedCups BETWEEN 0 AND 7)
);
CREATE TABLE LoyaltyEntry (
  entryId    TEXT PRIMARY KEY,
  cardId     TEXT NOT NULL REFERENCES LoyaltyCard(cardId),
  orderId    TEXT NOT NULL UNIQUE,
  earnedCups INTEGER NOT NULL CHECK (earnedCups >= 0),
  createdAt  TEXT NOT NULL
);
CREATE TABLE Voucher (
  voucherId      TEXT PRIMARY KEY,
  cardId         TEXT NOT NULL REFERENCES LoyaltyCard(cardId),
  sourceOrderId  TEXT NULL,
  appliedOrderId TEXT NULL UNIQUE,
  status         TEXT NOT NULL CHECK (status IN ('KHA_DUNG','DANG_GIU','DA_SU_DUNG','HET_HAN')),
  createdAt      TEXT NOT NULL,
  expiresAt      TEXT NOT NULL
);
