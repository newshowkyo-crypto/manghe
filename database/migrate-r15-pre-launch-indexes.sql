-- 上线前性能修复：为高频查询表添加索引
-- 执行前请备份数据库

-- 1. money_log: 会员流水查询（按 member_id + created_at）
CREATE INDEX IF NOT EXISTS idx_money_log_member ON money_log(member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_money_log_type ON money_log(type);

-- 2. admin_audit_log: 审计日志查询（按 admin_id + created_at）
CREATE INDEX IF NOT EXISTS idx_audit_admin ON admin_audit_log(admin_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_action ON admin_audit_log(action);
CREATE INDEX IF NOT EXISTS idx_audit_created ON admin_audit_log(created_at DESC);

-- 3. recharge_order: 充值订单查询
CREATE INDEX IF NOT EXISTS idx_recharge_member ON recharge_order(member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_recharge_status ON recharge_order(status);

-- 4. withdrawal: 提现查询（当前为空表，提前建索引）
CREATE INDEX IF NOT EXISTS idx_withdrawal_member ON withdrawal(member_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_withdrawal_status ON withdrawal(status);

-- 5. prize_record: 奖品记录（已有部分索引，补充）
CREATE INDEX IF NOT EXISTS idx_prize_order ON prize_record(order_no);
