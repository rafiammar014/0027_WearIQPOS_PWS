const express = require('express');
const router = express.Router();
const chatController = require('../controllers/chatController');
const { verifyToken, requireRole } = require('../middleware/authMiddleware');
const { chatLimiter } = require('../middleware/rateLimitMiddleware');

router.post(
  '/message',
  verifyToken,
  requireRole(['OWNER', 'KASIR']),
  chatLimiter,
  chatController.sendMessage
);

module.exports = router;
