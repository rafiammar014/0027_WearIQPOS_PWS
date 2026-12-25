const express = require('express');
const router = express.Router();
const aiController = require('../controllers/aiController');
const { verifyToken, requireOwner } = require('../middleware/authMiddleware');
const { aiGenerateLimiter } = require('../middleware/rateLimitMiddleware');

router.use(verifyToken, requireOwner);
router.get('/', aiController.getAiInsights);
// Daftarkan route statis /generate sebelum route dinamis /:id
router.post('/generate', aiGenerateLimiter, aiController.generateInsight);
router.get('/:id', aiController.getAiInsight);
router.put('/:id', aiController.updateInsight);
router.delete('/:id', aiController.deleteInsight);

module.exports = router;
