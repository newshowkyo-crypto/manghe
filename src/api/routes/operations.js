/**
 * B04 运营路由：VIP/团队/通知偏好/outbox
 */
const express = require('express');
const { getDB } = require('../lib/db');
const operations = require('../lib/operations');

const router = express.Router();

operations.ensureSchema(getDB());
const operationsHandler = operations.handler(getDB);

// ==================== VIP ====================
router.get('/vip/levels', operationsHandler.getVipLevels);
router.get('/vip/member', operationsHandler.getMemberVip);

// ==================== 团队 ====================
router.get('/team/stats', operationsHandler.getTeamStats);

// ==================== 通知偏好 ====================
router.get('/notification/preferences', operationsHandler.getNotificationPreferences);
router.post('/notification/preferences', operationsHandler.setNotificationPreference);

// ==================== Outbox ====================
router.get('/notification/outbox/pending', operationsHandler.getPendingOutbox);
router.post('/notification/outbox/create', operationsHandler.createOutboxEvent);
router.post('/notification/outbox/mark', operationsHandler.markOutboxSent);

module.exports = router;
