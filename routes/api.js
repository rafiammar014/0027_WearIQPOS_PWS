const express = require('express');
const router = express.Router();

const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const categoryRoutes = require('./categoryRoutes');
const productRoutes = require('./productRoutes');
// Aktifkan bertahap seiring migrasi controller & route berikutnya:
// const transactionRoutes = require('./transactionRoutes');
// const aiRoutes = require('./aiRoutes');

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/dashboard', dashboardRoutes);
router.use('/categories', categoryRoutes);
router.use('/products', productRoutes);
// router.use('/transactions', transactionRoutes);
// router.use('/ai-insights', aiRoutes);
// router.use('/ai', aiRoutes);

module.exports = router;
