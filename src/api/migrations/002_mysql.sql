-- R11 MySQL 迁移脚本
-- 从 SQLite 迁移到 MySQL 的评估脚本

-- 评估 SQLite → MySQL 类型映射
-- INTEGER PRIMARY KEY AUTOINCREMENT → INT AUTO_INCREMENT PRIMARY KEY
-- TEXT → VARCHAR(255) / TEXT
-- REAL → DECIMAL(10,2)
-- 时间戳：SQLite TEXT → MySQL DATETIME

-- 示例：member 表
CREATE TABLE IF NOT EXISTS member_mysql (
  id INT AUTO_INCREMENT PRIMARY KEY,
  mobile VARCHAR(20) UNIQUE,
  email VARCHAR(100) UNIQUE,
  username VARCHAR(50) UNIQUE,
  password VARCHAR(255) NOT NULL,
  nickname VARCHAR(50),
  avatar VARCHAR(500),
  gender TINYINT DEFAULT 0,
  level_id INT DEFAULT 1,
  star_level INT DEFAULT 0,
  balance INT DEFAULT 0,
  freeze_balance INT DEFAULT 0,
  integral INT DEFAULT 0,
  commission_income INT DEFAULT 0,
  invite_code VARCHAR(20) UNIQUE,
  inviter_id INT,
  status TINYINT DEFAULT 1,
  is_demo TINYINT DEFAULT 0,
  currency_code VARCHAR(3) DEFAULT 'CNY',
  timezone VARCHAR(50) DEFAULT 'Asia/Shanghai',
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_email (email),
  INDEX idx_invite_code (invite_code)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 示例：blind_box_order 表
CREATE TABLE IF NOT EXISTS blind_box_order_mysql (
  id INT AUTO_INCREMENT PRIMARY KEY,
  order_no VARCHAR(50) UNIQUE NOT NULL,
  member_id INT NOT NULL,
  box_id INT NOT NULL,
  buy_count INT DEFAULT 1,
  unit_price INT DEFAULT 0,
  total_price INT DEFAULT 0,
  pay_type TINYINT DEFAULT 1,
  status TINYINT DEFAULT 1,
  version_id INT,
  request_id VARCHAR(100),
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  paid_at DATETIME,
  drawn_at DATETIME,
  INDEX idx_member (member_id),
  INDEX idx_order_no (order_no)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 事务支持说明：
-- MySQL InnoDB 支持事务，可用于订单创建/开奖/库存扣减
-- BEGIN; ... COMMIT; 或 ROLLBACK;
